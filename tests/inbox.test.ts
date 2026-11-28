/**
 * Reading the inbox: real email text, triage in batches, and the background catch-up that reads a
 * backlog and sends one summary, without ever marking anything read. Gmail, OpenAI, and the agent
 * server are faked; storage is local files in a temporary folder.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let inbox: typeof import('../lib/inbox');
let catchUp: typeof import('../lib/inbox-catchup');
let inboxTool: any;
let gmailTool: any;

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-inbox-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  inbox = await import('../lib/inbox');
  catchUp = await import('../lib/inbox-catchup');
  inboxTool = (await import('../agents/tools/inbox')).default;
  gmailTool = (await import('../agents/tools/gmail')).default;
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url');
const write = (key: string, value: unknown) => writeFileSync(join(dir, 'kernova-data', `${key}.json`), JSON.stringify(value));

describe('reading an email', () => {
  it('finds the text in nested parts, prefers plain text, and turns HTML into text', () => {
    const nested = {
      mimeType: 'multipart/mixed',
      parts: [
        { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b64('<p>Hi</p>') } }, { mimeType: 'text/plain', body: { data: b64('Hi Godwin,\nThe invoice is attached.') } }] },
        { mimeType: 'application/pdf', filename: 'invoice.pdf', body: { attachmentId: 'a1' } },
      ],
    };
    expect(inbox.payloadText(nested)).toBe('Hi Godwin,\nThe invoice is attached.');
    const html = { mimeType: 'text/html', body: { data: b64('<html><head><style>p{}</style></head><body><p>Pay by <b>Friday</b> &amp; reply</p><script>x()</script></body></html>') } };
    expect(inbox.payloadText(html)).toBe('Pay by Friday & reply');
  });

  it('drops the quoted earlier messages of a reply', () => {
    expect(inbox.withoutQuotes('Sounds good, see you then.\n\nOn Mon, 3 Nov 2026, Ama <ama@x.com> wrote:\n> Lunch at 1?')).toBe('Sounds good, see you then.');
    expect(inbox.withoutQuotes('Yes\n> earlier line')).toBe('Yes');
  });

  it("knows Gmail's categories and groups repeats of one notification", () => {
    expect(inbox.categoryOf(['INBOX', 'CATEGORY_PROMOTIONS'])).toBe('promotions');
    expect(inbox.categoryOf(['INBOX', 'IMPORTANT'])).toBe('primary');
    expect(inbox.sameEmailKey({ from: 'SyncBooks <no-reply@syncbooks.app>', subject: 'Re: Order SO-1' }))
      .toBe(inbox.sameEmailKey({ from: 'no-reply@syncbooks.app', subject: 'order so-1' }));
  });
});

// ── A fake Gmail with a backlog, a fake OpenAI, and a fake agent server ──
interface FakeEmail { id: string; from: string; subject: string; body: string; labels?: string[] }
let mailbox: FakeEmail[];
let calls: { openai: number; modified: string[][]; chat: string[]; openaiEmails: number[] };
const originalFetch = globalThis.fetch;

function fakeFetch() {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.openai.com') {
      calls.openai++;
      const prompt: string = JSON.parse(String(init?.body)).messages[1].content;
      const blocks = [...prompt.matchAll(/--- EMAIL (\d+)\nFrom: .*\nDate: .*\nSubject: (.*)/g)];
      calls.openaiEmails.push(blocks.length);
      const emails = blocks.map(([, n, subject]) => ({
        n: Number(n),
        verdict: /invoice|pay/i.test(subject) ? 'action' : /question|lunch/i.test(subject) ? 'reply' : /result/i.test(subject) ? 'fyi' : 'ignore',
        summary: `About: ${subject}`,
        deadline: /invoice/i.test(subject) ? '2026-11-10' : null,
      }));
      return Response.json({ choices: [{ message: { content: JSON.stringify({ emails }) } }] });
    }
    if (url.hostname === 'gmail.googleapis.com') {
      const path = url.pathname.replace('/gmail/v1/users/me', '');
      if (path === '/messages/batchModify') {
        calls.modified.push(JSON.parse(String(init?.body)).ids);
        return new Response(null, { status: 204 });
      }
      if (path === '/messages') {
        const q = url.searchParams.get('q') ?? '';
        const wantsPromotions = /(^|\s)category:promotions/.test(q); // not "-category:promotions"
        const matching = mailbox.filter(m => (wantsPromotions ? m.labels?.includes('CATEGORY_PROMOTIONS') : !m.labels?.some(l => l.startsWith('CATEGORY_'))));
        const size = Number(url.searchParams.get('maxResults'));
        const start = Number(url.searchParams.get('pageToken') ?? 0);
        const page = matching.slice(start, start + size);
        return Response.json({ messages: page.map(m => ({ id: m.id })), resultSizeEstimate: matching.length, ...(start + size < matching.length && { nextPageToken: String(start + size) }) });
      }
      const one = /^\/messages\/(.+)$/.exec(path);
      if (one) {
        const m = mailbox.find(e => e.id === one[1])!;
        return Response.json({
          id: m.id, threadId: `t-${m.id}`, snippet: m.body.slice(0, 50), labelIds: ['INBOX', 'UNREAD', ...(m.labels ?? [])],
          payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }, { name: 'Date', value: 'Wed, 4 Nov 2026 09:00:00 +0000' }], body: { data: b64(m.body) } },
        });
      }
      if (path.startsWith('/labels/')) return Response.json({ messagesUnread: 7 });
    }
    if (url.pathname === '/threads/main-chat/messages') {
      calls.chat.push(JSON.parse(String(init?.body)).content);
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

beforeEach(() => {
  rmSync(join(dir, 'kernova-data'), { recursive: true, force: true });
  mkdirSync(join(dir, 'kernova-data'));
  write('settings', { timezone: 'Africa/Accra', userName: 'Godwin' });
  write('google-tokens', { access_token: 'tok', expiry_date: Date.now() + 3_600_000 });
  process.env.OPENAI_API_KEY = 'sk-test-key-for-the-fake';
  calls = { openai: 0, modified: [], chat: [], openaiEmails: [] };
  mailbox = [
    { id: 'p1', from: 'Ama <ama@gmail.com>', subject: 'Quick question about Saturday', body: 'Are we still on for Saturday?' },
    { id: 'p2', from: 'ECG <billing@ecg.com.gh>', subject: 'Your invoice', body: 'Please pay GHS 300 by 10 November.' },
    ...Array.from({ length: 45 }, (_, i) => ({ id: `n${i}`, from: 'SyncBooks <no-reply@syncbooks.app>', subject: 'Order SO-1 ready to post', body: 'Your scheduled order is ready.' })),
    { id: 'p3', from: 'University <exams@ug.edu.gh>', subject: 'Your results', body: 'Your results are out.' },
    ...Array.from({ length: 5 }, (_, i) => ({ id: `promo${i}`, from: 'Jumia <deals@jumia.com>', subject: 'Big sale', body: 'Up to 70% off', labels: ['CATEGORY_PROMOTIONS'] })),
  ];
  globalThis.fetch = fakeFetch();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('triage', () => {
  it('numbers the emails for the model and asks again about any it skipped', async () => {
    const emails = (await Promise.all(['p1', 'p2', 'p3'].map(id => inbox.fetchEmail(id, 'tok'))))!.filter(e => e !== null);
    let first = true;
    const fake = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: any, init?: RequestInit) => {
      if (String(input).includes('api.openai.com') && first) {
        first = false; // the model leaves one out the first time
        return Response.json({ choices: [{ message: { content: JSON.stringify({ emails: [{ n: 1, verdict: 'reply', summary: 'Ama asks about Saturday', deadline: null }, { n: 2, verdict: 'action', summary: 'Pay ECG', deadline: '2026-11-10' }] }) } }] });
      }
      return fake(input, init);
    }) as typeof fetch;
    const result = await inbox.triageEmails(emails, { apiKey: 'sk-x', today: 'Thursday, 2026-11-05' });
    expect(result.map(t => [t.id, t.verdict])).toEqual([['p1', 'reply'], ['p2', 'action'], ['p3', 'fyi']]);
  });
});

describe('inbox catch-up', () => {
  it('reads the backlog in batches, reads repeats once, and sends one summary when done', async () => {
    const started = await catchUp.startCatchUp('3months', 'tok');
    expect(started).toMatchObject({ status: 'running', total: 48 });

    expect(await catchUp.catchUpStep()).toBe(40);
    expect(calls.chat).toHaveLength(0); // not done yet
    expect(await catchUp.catchUpStep()).toBe(8);
    expect(await catchUp.catchUpStep()).toBe(0); // nothing left

    const state = (await catchUp.getCatchUp())!;
    expect(state).toMatchObject({ status: 'done', processed: 48, counts: { reply: 1, action: 1, fyi: 1, ignore: 45 } });
    // 45 copies of one notification were read once, and not again in the second batch
    expect(calls.openaiEmails.reduce((a, b) => a + b, 0)).toBe(4);
    expect(calls.modified).toEqual([]); // nothing marked read

    expect(calls.chat).toHaveLength(1);
    expect(calls.chat[0]).toContain('I went through your 48 unread emails in Primary from the last 3 months');
    expect(calls.chat[0]).toContain('1 need a reply · 1 need you to do something · 1 worth knowing · 45 newsletters and notifications');
    expect(calls.chat[0].indexOf('ECG')).toBeLessThan(calls.chat[0].indexOf('Ama')); // things to do first
    expect(calls.chat[0]).toContain('due 2026-11-10');
  });

  it('groups repeated notifications that need the user into one item with a count', () => {
    const item = (over: Partial<import('../lib/inbox-catchup').CatchUpItem>) => ({ key: 'k', count: 1, id: 'i', threadId: 't', from: 'A <a@x>', subject: 's', date: 'Wed, 4 Nov 2026 09:00:00 +0000', verdict: 'action' as const, summary: 'Post the order', deadline: null, ...over });
    const text = catchUp.catchUpSummary({
      status: 'done', scope: 'week', scopeLabel: 'the last week', pending: [], total: 6, processed: 6,
      counts: { reply: 0, action: 6, fyi: 0, ignore: 0 }, items: [item({ count: 6, from: 'SyncBooks <no-reply@syncbooks.app>' })], verdictByKey: {},
      startedAt: '', updatedAt: '',
    }, 'Africa/Accra');
    expect(text).toContain('• SyncBooks: Post the order (×6) (2026-11-04)');
  });

  it('the inbox tool starts a catch-up, reports progress, and lists what needs the user', async () => {
    const run = (params: Record<string, unknown>) => inboxTool.execute(params, { env: {}, log: () => {}, autonomous: false });
    expect(await run({ action: 'catchUp', scope: 'month' })).toMatchObject({ started: true, emails: 48, scope: 'the last month' });
    expect(await run({ action: 'catchUp' })).toMatchObject({ alreadyRunning: true });
    await catchUp.catchUpStep();
    await catchUp.catchUpStep();
    const results = await run({ action: 'results' });
    expect(results).toMatchObject({ status: 'done', read: 48 });
    expect(results.emails.map((e: any) => e.verdict)).toEqual(['action', 'reply']);
  });
});

describe('marking bulk mail as read', () => {
  const run = (params: Record<string, unknown>) => inboxTool.execute(params, { env: {}, log: () => {}, autonomous: false });

  it('needs the "Archive & organize" permission', async () => {
    expect(await run({ action: 'markRead', category: 'promotions', confirm: true })).toMatchObject({ blocked: true, setting: 'google_archiveEmail' });
    expect(calls.modified).toEqual([]);
  });

  it('shows the count first, and marks read only after confirmation', async () => {
    write('settings', { timezone: 'Africa/Accra', google_archiveEmail: true });
    expect(await run({ action: 'markRead', category: 'promotions' })).toMatchObject({ needsConfirmation: true, count: 5 });
    expect(calls.modified).toEqual([]);
    expect(await run({ action: 'markRead', category: 'promotions', confirm: true })).toMatchObject({ markedRead: 5 });
    expect(calls.modified).toEqual([['promo0', 'promo1', 'promo2', 'promo3', 'promo4']]);
  });
});

describe('new mail', () => {
  it('comes with its Gmail category, and Primary email with its text', async () => {
    mailbox = mailbox.filter(m => ['p1', 'promo0'].includes(m.id));
    const result = await gmailTool.execute({ action: 'newUnread' }, { env: {}, log: () => {}, autonomous: false });
    const listCall = vi.mocked(globalThis.fetch).mock.calls.map(([u]) => String(u)).find(u => u.includes('/messages?'))!;
    expect(new URL(listCall).searchParams.get('q')).toContain('-category:promotions -category:social');
    expect(result.emails).toEqual([expect.objectContaining({ id: 'p1', category: 'primary', text: 'Are we still on for Saturday?' })]);
  });
});

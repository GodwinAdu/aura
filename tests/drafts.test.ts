/**
 * Reply drafts: prepared by Aura, shown as cards, sent (or dismissed) with one tap.
 * Gmail and the Kernova backend are faked; storage is local files in a temporary folder.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRawEmail, headerValue, replySubject, addressOf, nameOf } from '../lib/gmail';
import { draftMarker, parseDraftMarkers } from '../lib/draft-markers';

const decode = (raw: string) => Buffer.from(raw, 'base64url').toString('utf8');

describe('building emails', () => {
  it("strips line breaks from headers so a value can't add headers (like a hidden Bcc)", () => {
    const raw = decode(buildRawEmail({ to: 'ama@example.com\r\nBcc: thief@evil.example', subject: 'Hi\nBcc: x@y.z', body: 'Hello' }));
    const headers = raw.split('\r\n\r\n')[0].split('\r\n');
    expect(headers.filter(h => /^bcc:/i.test(h))).toEqual([]);
    expect(headers[0]).toBe('To: ama@example.com Bcc: thief@evil.example');
  });

  it('encodes non-English subjects, threads replies, and keeps the body as written', () => {
    const raw = decode(buildRawEmail({ to: 'kofi@example.com', subject: 'Re: Akwaaba 🎉', body: 'Line 1\r\nLine 2', inReplyTo: '<a@x>', references: '<z@x>' }));
    expect(raw).toContain(`Subject: =?UTF-8?B?${Buffer.from('Re: Akwaaba 🎉').toString('base64')}?=`);
    expect(raw).toContain('In-Reply-To: <a@x>');
    expect(raw).toContain('References: <z@x> <a@x>');
    expect(raw.endsWith('\r\n\r\nLine 1\r\nLine 2')).toBe(true);
  });

  it('reads names and addresses, and prefixes Re: once', () => {
    expect(addressOf('"Ama Mensah" <ama@example.com>')).toBe('ama@example.com');
    expect(nameOf('"Ama Mensah" <ama@example.com>')).toBe('Ama Mensah');
    expect(nameOf('ama@example.com')).toBe('ama@example.com');
    expect(replySubject('Quarterly review')).toBe('Re: Quarterly review');
    expect(replySubject('RE: Quarterly review')).toBe('RE: Quarterly review');
    expect(headerValue('a\r\n\r\nb')).toBe('a b');
  });
});

describe('draft markers', () => {
  it('splits a message into its text and the drafts it shows', () => {
    const message = `Ama asked about Thursday — I drafted a yes below.\n\n${draftMarker('abc123XYZ')}\n${draftMarker('def456UVW')}`;
    expect(parseDraftMarkers(message)).toEqual({ text: 'Ama asked about Thursday — I drafted a yes below.', draftIds: ['abc123XYZ', 'def456UVW'] });
    expect(parseDraftMarkers('No drafts here [[draft:x]]').draftIds).toEqual([]); // too short to be an ID
  });
});

describe('the draft flow', () => {
  let dir: string;
  let cwd: string;
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body?: any }> = [];
  let draftReply: any;
  let notifyUser: any;
  let route: typeof import('../app/api/drafts/[id]/route');
  let drafts: typeof import('../lib/drafts');

  const writeJson = (key: string, value: unknown) => writeFileSync(join(dir, 'kernova-data', `${key}.json`), JSON.stringify(value));

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    cwd = process.cwd();
    dir = mkdtempSync(join(tmpdir(), 'aura-drafts-'));
    mkdirSync(join(dir, 'kernova-data'));
    process.chdir(dir);
    draftReply = (await import('../agents/tools/draft-reply')).default;
    notifyUser = (await import('../agents/tools/notify-user')).default;
    route = await import('../app/api/drafts/[id]/route');
    drafts = await import('../lib/drafts');
  });

  afterAll(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    requests.length = 0;
    writeJson('settings', { autonomousMode: true });
    writeJson('google-tokens', { access_token: 'tok', expiry_date: Date.now() + 3_600_000 });
    writeJson('email_drafts', []);
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      requests.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (u.includes('/messages/m1?')) {
        return Response.json({
          id: 'm1', threadId: 't1', snippet: 'Does Thursday 3pm work?',
          payload: { headers: [
            { name: 'From', value: 'Ama Mensah <ama@example.com>' },
            { name: 'Subject', value: 'Review' },
            { name: 'Message-ID', value: '<orig@mail>' },
          ] },
        });
      }
      if (u.includes('/messages/n1?')) {
        return Response.json({ id: 'n1', threadId: 't2', payload: { headers: [{ name: 'From', value: 'GitHub <noreply@github.com>' }] } });
      }
      if (u.endsWith('/messages/send')) return Response.json({ id: 'sent1', threadId: 't1' });
      if (u.includes('/threads/main-chat/messages')) return Response.json({ message: { id: 'x' } }, { status: 201 });
      return new Response('not found', { status: 404 });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const ctx = { env: {}, log: () => {}, autonomous: true, trigger: 'email-monitor' };

  it('prepares a draft without sending, and the next message shows it as a card', async () => {
    const draft = await draftReply.execute({ messageId: 'm1', body: 'Thursday 3pm works — see you then.' }, ctx);
    expect(draft).toMatchObject({ drafted: true, to: 'ama@example.com', subject: 'Re: Review' });
    expect(requests.some(r => r.url.endsWith('/messages/send'))).toBe(false);

    await notifyUser.execute({ message: 'Ama asked about Thursday — I drafted a yes below.' }, ctx);
    const posted = requests.find(r => r.url.includes('/threads/main-chat/messages'))!.body.content;
    expect(parseDraftMarkers(posted)).toEqual({ text: 'Ama asked about Thursday — I drafted a yes below.', draftIds: [draft.draftId] });

    // Shown once: the next message doesn't repeat it
    requests.length = 0;
    await notifyUser.execute({ message: 'Another update.' }, ctx);
    expect(requests.find(r => r.url.includes('/threads/main-chat/messages'))!.body.content).toBe('Another update.');
  });

  it("doesn't draft replies to automated senders", async () => {
    expect(await draftReply.execute({ messageId: 'n1', body: 'Thanks!' }, ctx)).toMatchObject({ skipped: true });
  });

  it('sends the (edited) reply in the same thread when the user taps Send', async () => {
    const { draftId } = await draftReply.execute({ messageId: 'm1', body: 'Thursday works.' }, ctx);
    const res = await route.POST(new Request(`http://localhost/api/drafts/${draftId}`, {
      method: 'POST', body: JSON.stringify({ action: 'send', body: 'Thursday 3pm works, see you then!' }),
    }) as any, { params: Promise.resolve({ id: draftId }) });
    expect(res.status).toBe(200);

    const send = requests.find(r => r.url.endsWith('/messages/send'))!;
    expect(send.body.threadId).toBe('t1');
    const raw = decode(send.body.raw);
    expect(raw).toContain('To: ama@example.com');
    expect(raw).toContain('In-Reply-To: <orig@mail>');
    expect(raw).toContain('Thursday 3pm works, see you then!');
    expect((await drafts.getDraft(draftId))?.status).toBe('sent');

    // Can't be sent twice
    const again = await route.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ action: 'send' }) }) as any, { params: Promise.resolve({ id: draftId }) });
    expect(again.status).toBe(409);
  });

  it('needs "Send email" to send, and can be dismissed', async () => {
    const { draftId } = await draftReply.execute({ messageId: 'm1', body: 'Sure.' }, ctx);
    writeJson('settings', { autonomousMode: true, google_sendEmail: false });
    const blocked = await route.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ action: 'send' }) }) as any, { params: Promise.resolve({ id: draftId }) });
    expect(blocked.status).toBe(403);
    expect(requests.some(r => r.url.endsWith('/messages/send'))).toBe(false);

    const dismissed = await route.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ action: 'dismiss' }) }) as any, { params: Promise.resolve({ id: draftId }) });
    expect((await dismissed.json()).draft.status).toBe('dismissed');
  });
});

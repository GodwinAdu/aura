/**
 * Aura's agent loop (lib/brain): which tools a request gets, the check-in time slots, the day
 * journal, background tasks, and a full loop run against a fake OpenAI (tool call, then streamed
 * answer). Storage is local files in a temp folder.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let tools: typeof import('../lib/brain/tools');
let gates: typeof import('../lib/trigger-gates');
let dayLog: typeof import('../lib/day-log');
let tasks: typeof import('../lib/tasks');
let loop: typeof import('../lib/brain/loop');
let settings: typeof import('../lib/settings');
let profile: typeof import('../lib/brain/profile');

const ENV_KEYS = ['DATABASE_URL', 'FREELLMAPI_API_KEY', 'AURA_MODEL_PROVIDER', 'OPENAI_API_KEY', 'AURA_OPENAI_MODEL'];
const savedEnv = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.FREELLMAPI_API_KEY;
  process.env.AURA_MODEL_PROVIDER = 'openai';
  process.env.OPENAI_API_KEY = 'sk-test-0123456789';
  process.env.AURA_OPENAI_MODEL = 'gpt-test';
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-brain-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  tools = await import('../lib/brain/tools');
  gates = await import('../lib/trigger-gates');
  dayLog = await import('../lib/day-log');
  tasks = await import('../lib/tasks');
  loop = await import('../lib/brain/loop');
  settings = await import('../lib/settings');
  profile = await import('../lib/brain/profile');
  await settings.updateSettings({ timezone: 'Africa/Accra', userName: 'Godwin' });
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('tools for a request', () => {
  it('gives a plain message only the core tools', () => {
    const names = tools.toolsForChat('hello, how are you?');
    expect(names).toContain('day-log');
    expect(names).toContain('save-note');
    expect(names).not.toContain('draft-reply');
    expect(names).not.toContain('spotify');
    expect(names.length).toBeLessThanOrEqual(tools.CORE_TOOLS.length);
  });

  it('adds the groups a message calls for, and groups loaded earlier', () => {
    expect(tools.toolsForChat('reply to the email from Ama')).toContain('draft-reply');
    expect(tools.toolsForChat('I spent 50 cedis on lunch')).toContain('log-expense');
    expect(tools.toolsForChat('hello', ['life'])).toContain('track-habit');
  });

  it('has every tool it names', () => {
    const all = [...tools.CORE_TOOLS, ...tools.AUTONOMOUS_TOOLS, ...Object.values(tools.TOOL_GROUPS).flatMap(g => g.tools)];
    // specsFor throws on an unknown name
    expect(() => tools.specsFor([...new Set(all)])).not.toThrow();
  });

  it('turns Kernova parameters into JSON Schema', () => {
    expect(tools.toJsonSchema({
      action: { type: 'string', description: 'What', required: true, enum: ['a', 'b'] },
      ids: { type: 'array', description: 'Which' },
    })).toEqual({
      type: 'object',
      properties: {
        action: { type: 'string', description: 'What', enum: ['a', 'b'] },
        ids: { type: 'array', description: 'Which', items: { type: 'string' } },
      },
      required: ['action'],
    });
  });

  it('reports bad arguments to the model instead of running the tool', async () => {
    const result = await tools.runTool('mood-journal', { action: 'log', energy: 'lots' }, { autonomous: false });
    expect(result).toMatchObject({ error: expect.stringContaining('energy') });
    expect(await tools.runTool('no-such-tool', {}, { autonomous: false })).toMatchObject({ error: expect.any(String) });
  });
});

describe('check-in time slots', () => {
  const at = (time: string) => ({ date: '2026-12-08', time });

  it('is due within the window after a time, once', () => {
    expect(gates.dueSlot(at('10:29'), '10:30, 13:30, 17:00', undefined)).toBeNull();
    expect(gates.dueSlot(at('10:40'), '10:30, 13:30, 17:00', undefined)).toBe('2026-12-08 10:30');
    expect(gates.dueSlot(at('10:40'), '10:30, 13:30, 17:00', '2026-12-08 10:30')).toBeNull();
    expect(gates.dueSlot(at('11:20'), '10:30, 13:30, 17:00', undefined)).toBeNull();
    expect(gates.dueSlot(at('17:05'), '10:30,13:30,17:00', '2026-12-08 13:30')).toBe('2026-12-08 17:00');
  });

  it('ignores times that are not times', () => {
    expect(gates.dueSlot(at('09:10'), 'soon, 9:00', undefined)).toBe('2026-12-08 09:00');
    expect(gates.dueSlot(at('09:10'), '', undefined)).toBeNull();
  });
});

describe('day journal', () => {
  it('keeps what the user shares, by local day, and follow-ups once', async () => {
    const now = new Date('2026-12-08T12:15:00Z');
    await dayLog.addDayEntry({ text: 'Waakye with Ama', kind: 'food', now });
    await dayLog.addDayEntry({ text: 'Job interview at 3pm', kind: 'plan', followUp: true, now });
    await dayLog.addDayEntry({ text: 'Felt great', kind: 'not-a-kind', now });

    const today = await dayLog.dayEntries('2026-12-08');
    expect(today.map(e => e.kind)).toEqual(['food', 'plan', 'other']);
    expect(dayLog.formatEntries(today)).toContain('12:15 🍽️ Waakye with Ama');

    const pending = await dayLog.pendingFollowUps(now);
    expect(pending.map(e => e.text)).toEqual(['Job interview at 3pm']);
    await dayLog.markFollowedUp(pending.map(e => e.id));
    expect(await dayLog.pendingFollowUps(now)).toEqual([]);
  });
});

describe('background tasks', () => {
  it('runs when due, retries a failure, and moves a repeating task to its next time', async () => {
    const now = new Date('2026-12-08T09:00:00Z');
    const once = await tasks.createTask({ goal: 'Find three flights to Lagos', now });
    const weekly = await tasks.createTask({ goal: 'Sum up my spending', title: 'Spending', when: 'friday 17:00', repeat: 'weekly', now });
    expect('error' in once || 'error' in weekly).toBe(false);
    if ('error' in once || 'error' in weekly) return;

    const claimed = await tasks.claimDueTask(now);
    expect(claimed?.id).toBe(once.id);
    expect(await tasks.claimDueTask(now)).toBeNull(); // the weekly one isn't due yet, the first is running

    // A failure is tried again a few minutes later
    const retry = await tasks.finishTask(once.id, { error: 'Search failed' }, now);
    expect(retry?.status).toBe('pending');
    expect(Date.parse(retry!.runAt)).toBeGreaterThan(now.getTime());

    const friday = new Date('2026-12-11T17:01:00Z');
    const due = (await tasks.claimDueTask(friday))!;
    const second = due.id === once.id ? (await tasks.finishTask(once.id, { result: 'Done' }, friday), (await tasks.claimDueTask(friday))!) : due;
    expect(second.id).toBe(weekly.id);
    const after = await tasks.finishTask(weekly.id, { result: 'You spent 420 cedis' }, friday);
    expect(after?.status).toBe('pending');
    expect(after?.runAt.startsWith('2026-12-18')).toBe(true);
    expect(after?.result).toBe('You spent 420 cedis');
  });

  it('refuses a time it cannot read', async () => {
    expect(await tasks.createTask({ goal: 'x', when: 'whenever-ish' })).toMatchObject({ error: expect.any(String) });
  });
});

/** A Server-Sent Events response from a list of events */
function sse(events: unknown[]): Response {
  const body = events.map(e => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('the agent loop', () => {
  it('uses a tool, feeds back the result, and streams the answer', async () => {
    profile.clearProfileCache();
    const openaiBodies: any[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/memory/search')) {
        return Response.json({ entries: [
          { content: 'Godwin lives in Kumasi', tags: ['personal'] },
          { content: '[RULE] Never use the word "delve"', tags: ['rule'] },
        ] });
      }
      if (url.startsWith('https://api.openai.com/v1/responses')) {
        const body = JSON.parse(String(init?.body));
        openaiBodies.push(body);
        if (openaiBodies.length === 1) {
          return sse([
            { type: 'response.output_text.delta', delta: 'Noted. ' },
            { type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs_1', encrypted_content: 'xyz', summary: [] } },
            { type: 'response.output_item.done', item: { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'day-log', arguments: '{"action":"add","text":"Lunch with Kofi","kind":"people"}' } },
            { type: 'response.completed', response: { usage: { input_tokens: 10, output_tokens: 5 } } },
          ]);
        }
        return sse([
          { type: 'response.output_text.delta', delta: 'Enjoy ' },
          { type: 'response.output_text.delta', delta: 'your afternoon, Godwin!' },
          { type: 'response.completed', response: {} },
        ]);
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const pieces: string[] = [];
    const statuses: string[] = [];
    const result = await loop.runAgent({
      mode: 'chat',
      input: 'Just had lunch with Kofi',
      history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hey Godwin!' }],
      onText: p => pieces.push(p),
      onStatus: s => statuses.push(s),
    });

    expect(result.text).toBe('Noted. \n\nEnjoy your afternoon, Godwin!');
    expect(pieces.join('')).toBe(result.text);
    expect(statuses).toEqual(['Noting that down…']);
    expect(result.tools.map(t => t.name)).toEqual(['day-log']);

    // The day journal has it
    const today = await dayLog.dayEntries();
    expect(today.some(e => e.text === 'Lunch with Kofi' && e.kind === 'people')).toBe(true);

    // First call: real turns, the profile and rules in the instructions, core tools plus load-tools
    const first = openaiBodies[0];
    expect(first.input).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Hey Godwin!' },
      { role: 'user', content: 'Just had lunch with Kofi' },
    ]);
    expect(first.instructions).toContain('Godwin lives in Kumasi');
    expect(first.instructions).toContain('Never use the word "delve"');
    expect(first.instructions).toContain('Name: Godwin');
    expect(first.instructions).toMatch(/NOW: \w+day \d{4}-\d{2}-\d{2}/);
    expect(first.tools.map((t: any) => t.name)).toContain('load-tools');
    expect(first.stream).toBe(true);

    // Second call: the reasoning and tool call went back, with the tool's result
    const second = openaiBodies[1];
    const types = second.input.map((i: any) => i.type ?? i.role);
    expect(types.slice(-3)).toEqual(['reasoning', 'function_call', 'function_call_output']);
    expect(second.input.at(-1)).toMatchObject({ call_id: 'call_1', output: expect.stringContaining('"saved":true') });
  });

  it('loads a tool group the model asks for', async () => {
    let calls = 0;
    let secondTools: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/memory/search')) return Response.json({ entries: [] });
      if (url.startsWith('https://api.openai.com')) {
        calls++;
        if (calls === 1) {
          return sse([{ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c1', name: 'load-tools', arguments: '{"groups":["home"]}' } }]);
        }
        secondTools = JSON.parse(String(init?.body)).tools.map((t: any) => t.name);
        return sse([{ type: 'response.output_text.delta', delta: 'Okay.' }]);
      }
      return new Response('', { status: 404 });
    }));
    const result = await loop.runAgent({ mode: 'chat', input: 'hmm' });
    expect(result.text).toBe('Okay.');
    expect(secondTools).toContain('location');
  });

  it('says what went wrong when the model fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/memory/search')) return Response.json({ entries: [] });
      return Response.json({ error: { message: 'You exceeded your current quota' } }, { status: 429 });
    }));
    await expect(loop.runAgent({ mode: 'chat', input: 'hi' })).rejects.toThrow(/429: You exceeded your current quota/);
  });
});

describe('what Aura still wants to hear about today', () => {
  const entry = (time: string, text: string) => ({ id: time, date: '2026-12-08', time, kind: 'other' as const, text, at: '' });

  it('lists the parts of the day so far with nothing in the journal', () => {
    expect(dayLog.uncoveredParts([], '10:00')).toEqual(['morning']);
    expect(dayLog.uncoveredParts([entry('09:10', 'Gym')], '16:00')).toEqual(['midday', 'afternoon']);
    // Mentioning a part of the day covers it, whenever it was written
    expect(dayLog.uncoveredParts([entry('19:30', 'Had a big lunch with the team this afternoon')], '19:45')).toEqual(['morning']);
  });
});

describe('day check-ins', () => {
  it('counts the check-ins sent today since the user last wrote', async () => {
    const { unansweredCount } = await import('../agents/triggers/day-check-in');
    const day = Date.parse('2026-12-08T00:00:00Z');
    const sent = ['2026-12-07T17:00:00Z', '2026-12-08T09:30:00Z', '2026-12-08T12:00:00Z'];
    expect(unansweredCount(sent, Date.parse('2026-12-08T10:00:00Z'), day)).toBe(1);
    expect(unansweredCount(sent, 0, day)).toBe(2);
    expect(unansweredCount(sent, Date.parse('2026-12-08T12:30:00Z'), day)).toBe(0);
  });
});

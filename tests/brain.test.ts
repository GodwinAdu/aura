/**
 * Aura's agent loop (lib/brain): which tools a request gets, the check-in time slots, the day
 * journal, background tasks, and full loop runs on a fake Kernova engine (tool call, then streamed
 * answer). Storage is local files in a temp folder.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeEngine } from './fake-kernova';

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

  it('starts free models with fewer tools, and adds what the words call for', () => {
    const lean = (text: string) => tools.toolsForChat(text, [], true);
    expect(lean('thanks!')).toEqual(tools.LEAN_TOOLS);
    expect(lean('What is 17 times 23?')).toContain('calculate');
    expect(lean('Every Friday, sum up my week')).toContain('background-task');
    expect(lean('reply to the email from Ama')).toContain('gmail');
    // Nothing is out of reach: every tool left out is in a group the model can load
    const loadable = new Set(Object.values(tools.TOOL_GROUPS).flatMap(g => g.tools));
    expect(tools.CORE_TOOLS.filter(t => !tools.LEAN_TOOLS.includes(t) && !loadable.has(t))).toEqual([]);

    const job = tools.toolsForAutonomous(['todoist'], { job: 'New email arrived: suggest a reply' });
    expect(job).toContain('notify-user');
    expect(job).toContain('draft-reply');
    expect(job.length).toBeLessThan(tools.toolsForAutonomous().length);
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

/** Memories on Kernova; everything else isn't there */
const memories = (...entries: Array<{ content: string; tags: string[] }>) => vi.stubGlobal('fetch', vi.fn(async (url: string) =>
  (url.includes('/memory/search') ? Response.json({ entries }) : new Response('not found', { status: 404 }))));

describe('the agent loop', () => {
  it('uses a tool, feeds back the result, and streams the answer', async () => {
    profile.clearProfileCache();
    memories({ content: 'Godwin lives in Kumasi', tags: ['personal'] }, { content: '[RULE] Never use the word "delve"', tags: ['rule'] });
    const { engine, requests } = fakeEngine(
      { content: 'Noted. ', toolCalls: [{ id: 'call_1', name: 'day-log', arguments: { action: 'add', text: 'Lunch with Kofi', kind: 'people' } }], providerData: { reasoning: 'xyz' } },
      { content: 'Enjoy your afternoon, Godwin!' },
    );

    const pieces: string[] = [];
    const statuses: string[] = [];
    const result = await loop.runAgent({
      mode: 'chat',
      input: 'Just had lunch with Kofi',
      engine,
      history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hey Godwin!' }],
      onText: p => pieces.push(p),
      onStatus: s => statuses.push(s),
    });

    expect(result.text).toBe('Noted. \n\nEnjoy your afternoon, Godwin!');
    expect(pieces.join('')).toBe(result.text);
    expect(pieces.length).toBeGreaterThan(3);
    expect(statuses).toEqual(['Noting that down…']);
    expect(result.tools.map(t => t.name)).toEqual(['day-log']);

    // The day journal has it
    const today = await dayLog.dayEntries();
    expect(today.some(e => e.text === 'Lunch with Kofi' && e.kind === 'people')).toBe(true);

    // First call: the profile and rules in the instructions, real turns, core tools plus load-tools
    const [instructions, ...turns] = requests[0].messages;
    expect(turns).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Hey Godwin!' },
      { role: 'user', content: 'Just had lunch with Kofi' },
    ]);
    expect(instructions.role).toBe('system');
    expect(instructions.content).toContain('Godwin lives in Kumasi');
    expect(instructions.content).toContain('Never use the word "delve"');
    expect(instructions.content).toContain('Name: Godwin');
    expect(instructions.content).toMatch(/NOW: \w+day \d{4}-\d{2}-\d{2}/);
    expect(requests[0].tools!.map(t => t.name)).toContain('load-tools');

    // Second call: the model's own data and tool call went back, with the tool's result
    const [asked, answered] = requests[1].messages.slice(-2);
    expect(asked).toMatchObject({ role: 'assistant', toolCalls: [{ id: 'call_1' }], providerData: { reasoning: 'xyz' } });
    expect(answered).toMatchObject({ role: 'tool', toolCallId: 'call_1', content: expect.stringContaining('"saved":true') });
  });

  it('loads a tool group the model asks for', async () => {
    memories();
    const { engine, requests } = fakeEngine({ toolCalls: [{ id: 'c1', name: 'load-tools', arguments: { groups: ['home'] } }] }, { content: 'Okay.' });
    const result = await loop.runAgent({ mode: 'chat', input: 'hmm', engine });
    expect(result.text).toBe('Okay.');
    expect(requests[1].tools!.map(t => t.name)).toContain('location');
  });

  it("searches the web with Kernova's own tool", async () => {
    memories();
    const { engine, requests, used } = fakeEngine({ toolCalls: [{ id: 'c1', name: 'web-search', arguments: { query: 'cedi rate' } }] }, { content: 'Here it is.' });
    await loop.runAgent({ mode: 'chat', input: 'What is the cedi rate?', engine });
    expect(used).toEqual([{ name: 'web-search', params: { query: 'cedi rate' } }]);
    expect(requests[1].messages.at(-1)!.content).toContain('https://example.org/a');
  });

  it('answers with what it has when it runs out of steps', async () => {
    memories();
    const again = { toolCalls: [{ id: 'c', name: 'calculate', arguments: { expression: '1+1' } }] };
    const { engine, requests } = fakeEngine(again, again, { content: 'Two.' });
    expect((await loop.runAgent({ mode: 'chat', input: 'add', engine, maxSteps: 2 })).text).toBe('Two.');
    expect(requests[2].tools).toBeUndefined();
  });

  it('says what went wrong when the model fails', async () => {
    memories();
    const { engine } = fakeEngine(new Error('You exceeded your current quota'));
    await expect(loop.runAgent({ mode: 'chat', input: 'hi', engine })).rejects.toThrow('You exceeded your current quota');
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

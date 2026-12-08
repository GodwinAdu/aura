/**
 * Background tasks: work the user hands to Aura that shouldn't make them wait ("research flights to
 * Lagos for March and tell me the best three", "every Friday, tell me what I spent this week").
 *
 * A task is saved with when to run; the `task-runner` trigger checks every minute and runs due tasks
 * through Aura's agent loop as autonomous runs (so tools that act on email or calendar still need
 * Autonomous mode and their Auto- permissions). The result goes to the chat and the user's phone.
 */

import { collection } from './collections';
import { getSettings } from './settings';
import { nextOccurrence, parseRepeat, parseWhen, type Repeat } from './reminders';

export interface BackgroundTask {
  id: string;
  /** What to do, with everything needed to do it */
  goal: string;
  /** A short name for lists ("Lagos flights") */
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  /** When it should run next (ISO) */
  runAt: string;
  repeat?: Repeat;
  createdAt: string;
  lastRunAt?: string;
  /** The latest result Aura reported */
  result?: string;
  error?: string;
  attempts: number;
}

const tasks = collection<BackgroundTask>('background_tasks', 'task', 500);

/** A run longer than this is treated as stopped (Aura restarted mid-run) and tried again */
const STALE_MS = 15 * 60_000;
const MAX_ATTEMPTS = 3;

export async function listTasks(): Promise<BackgroundTask[]> {
  return tasks.all();
}

export async function createTask(input: { goal: string; title?: string; when?: string; repeat?: string; now?: Date }): Promise<BackgroundTask | { error: string }> {
  const now = input.now ?? new Date();
  const zone = String((await getSettings()).timezone || 'UTC');
  const runAt = input.when?.trim() ? parseWhen(input.when, zone, now) : now;
  if (!runAt) return { error: `I couldn't understand the time "${input.when}". Try "tomorrow 9am" or "friday 17:00".` };
  const repeat = input.repeat ? parseRepeat(input.repeat) : null;
  if (input.repeat && !repeat) return { error: `Repeat must be daily, weekdays, weekly, monthly, quarterly, or yearly.` };
  return tasks.add({
    goal: input.goal.trim(),
    title: (input.title?.trim() || input.goal.trim()).slice(0, 80),
    status: 'pending',
    runAt: runAt.toISOString(),
    ...(repeat && { repeat }),
    createdAt: now.toISOString(),
    attempts: 0,
  });
}

export async function cancelTask(idOrTitle: string): Promise<BackgroundTask | null> {
  const all = await tasks.all();
  const wanted = idOrTitle.toLowerCase();
  const task = all.find(t => t.id === idOrTitle)
    ?? all.find(t => (t.status === 'pending' || t.status === 'running') && t.title.toLowerCase().includes(wanted));
  if (!task) return null;
  return tasks.update(task.id, { status: 'cancelled' });
}

/** The next task due to run, marked as running; null when none is due */
export async function claimDueTask(now = new Date()): Promise<BackgroundTask | null> {
  const all = await tasks.all();
  const due = all
    .filter(t =>
      (t.status === 'pending' && Date.parse(t.runAt) <= now.getTime())
      || (t.status === 'running' && now.getTime() - Date.parse(t.lastRunAt ?? t.runAt) > STALE_MS))
    .sort((a, b) => a.runAt.localeCompare(b.runAt))[0];
  if (!due) return null;
  return tasks.update(due.id, { status: 'running', lastRunAt: now.toISOString(), attempts: due.attempts + 1 });
}

/** Records a run's outcome; repeating tasks move to their next time */
export async function finishTask(id: string, outcome: { result?: string; error?: string }, now = new Date()): Promise<BackgroundTask | null> {
  const task = (await tasks.all()).find(t => t.id === id);
  if (!task || task.status === 'cancelled') return task ?? null;
  if (outcome.error && task.attempts < MAX_ATTEMPTS) {
    // Try again in a few minutes
    return tasks.update(id, { status: 'pending', error: outcome.error, runAt: new Date(now.getTime() + 5 * 60_000).toISOString() });
  }
  if (task.repeat) {
    const zone = String((await getSettings()).timezone || 'UTC');
    const next = nextOccurrence(new Date(task.runAt), task.repeat, zone, now);
    return tasks.update(id, { status: 'pending', runAt: next.toISOString(), result: outcome.result, error: outcome.error, attempts: 0 });
  }
  return tasks.update(id, { status: outcome.error ? 'failed' : 'done', result: outcome.result, error: outcome.error });
}

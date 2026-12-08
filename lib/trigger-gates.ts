/**
 * When Aura's triggers run, decided in code before any model call.
 *
 * - `when: gate(...)` checks (Kernova 2.0.1+) skip a trigger's run before it starts, so
 *   switched-off features, quiet hours, and "nothing new" checks cost nothing.
 * - Daily triggers run at the time set in Settings, in the user's time zone.
 * - Email and calendar triggers only run when Gmail or Calendar has something they haven't
 *   seen (a plain API call, no model).
 * - Repeating triggers use `everyMinutes` with event '* * * * *': the last check is saved, so
 *   restarting Aura (which `kernova dev` does on every file change) doesn't reset the countdown.
 *   Kernova's own 'schedule.6h' timers start over at each restart and may never fire.
 * - Each gate records when its trigger last ran, and the list of gated triggers is saved for the
 *   Activity page ("What Aura does on its own").
 * - triggerSettingOff() lets tools refuse to act for a switched-off trigger.
 */

import { getSettings, inQuietHours, localParts, minutesOf, type Settings, type SettingKey } from './settings';
import { getValidGoogleToken, loadGoogleTokens } from './google';
import { storageGet, storageSet } from './storage';
import { deliverDueReminders } from './reminders';
import { learnFromConversations } from './memory-keeper';
import { catchUpStep } from './inbox-catchup';

/** Triggers controlled by an on/off setting */
const TRIGGER_SETTINGS: Record<string, { key: SettingKey; label: string }> = {
  'morning-briefing': { key: 'dailyBriefingEnabled', label: 'The morning briefing' },
  'weekly-summary': { key: 'weeklyReviewEnabled', label: 'The weekly summary' },
  'email-digest': { key: 'emailDigestEnabled', label: 'The email digest' },
  'proactive-check': { key: 'proactiveSuggestions', label: 'Proactive suggestions' },
  'financial-awareness': { key: 'financialAwarenessEnabled', label: 'Financial awareness' },
  'life-patterns': { key: 'lifePatternsEnabled', label: 'Life patterns analysis' },
  'social-awareness': { key: 'socialAwarenessEnabled', label: 'Social awareness' },
  'smart-scheduler': { key: 'smartSchedulerEnabled', label: 'Smart scheduler' },
  'context-bridge': { key: 'contextBridgeEnabled', label: 'Context bridging' },
  'scheduled-sender': { key: 'scheduledSenderEnabled', label: 'Scheduled message sender' },
  'memory-keeper': { key: 'learnFromChats', label: 'Learning from your chats' },
  'day-check-in': { key: 'dayCheckinsEnabled', label: 'Check-ins through the day' },
};

/** The name of the switched-off feature when `trigger` is turned off in settings, else null */
export function triggerSettingOff(trigger: string | undefined, settings: Settings): string | null {
  const gateFor = trigger ? TRIGGER_SETTINGS[trigger] : undefined;
  return gateFor && settings[gateFor.key] === false ? gateFor.label : null;
}

export interface GateOptions {
  /** The trigger's name: its on/off setting and remembered state */
  trigger: string;
  /** Skip during quiet hours */
  quiet?: boolean;
  /** Needs Autonomous mode (it acts on email or calendar on its own) */
  autonomy?: boolean;
  /** Needs Google connected */
  google?: boolean;
  /**
   * Run once a day at this local time: a setting holding "HH:MM" (e.g. 'morningBriefing'), or a
   * literal "HH:MM". Runs within `windowMinutes` (default 60) after it, if Aura was running
   */
  dailyAt?: SettingKey | string;
  /** With dailyAt: only on this weekday (0 = Sunday) */
  weekday?: number;
  windowMinutes?: number;
  /** Only when Gmail has unread inbox email this trigger hasn't seen yet */
  newMail?: boolean;
  /** Only when a calendar event this trigger hasn't seen starts within this many minutes */
  upcomingWithinMinutes?: number;
  /**
   * Check at most every this many minutes (use with event '* * * * *'). The time of the last check
   * is saved, so restarts don't reset it. The very first check only starts the clock, so a newly
   * started Aura doesn't run every trigger at once.
   */
  everyMinutes?: number;
  /** Only when a scheduled message is due that this trigger hasn't woken up for yet */
  dueScheduledMessages?: boolean;
  /** Sends due reminders in code (lib/reminders.ts) and never starts an agent run */
  deliverReminders?: boolean;
  /** Learns facts from new chat messages in code (lib/memory-keeper.ts); never starts an agent run */
  learnFromChats?: boolean;
  /** Reads the next batch of an inbox catch-up the user asked for (lib/inbox-catchup.ts); never starts an agent run */
  inboxCatchUp?: boolean;
  /**
   * Run at each of several local times a day: a setting holding "HH:MM, HH:MM, ..." (the day
   * check-ins). Each time runs once, within `windowMinutes` (default 45) after it
   */
  dailyAtEach?: SettingKey;
  /** Skip when the user wrote in chat within this many minutes (they're already talking to Aura) */
  unlessChattedWithinMinutes?: number;
  /** Runs due background tasks (lib/tasks.ts) through Aura's agent loop; never starts a Kernova run */
  runTasks?: boolean;
  /**
   * What Aura does when the gate opens, run by Aura's own agent loop (lib/brain) instead of
   * Kernova's agent: the goal (or a function giving it, null to skip) and tools beyond the usual set.
   * The gate then returns false, so Kernova never starts its own run
   */
  run?: { goal: string | (() => Promise<string | null>); tools?: string[] };
}

export interface GateState {
  /** Local date of the last daily run */
  lastDay?: string;
  /** IDs (email, events, scheduled messages) this trigger has already seen */
  seen?: string[];
  /** When an `everyMinutes` trigger last checked (ISO time) */
  lastCheckAt?: string;
  /** When the trigger last ran (ISO time) */
  lastRunAt?: string;
  /** With dailyAtEach: the last time slot that ran ("YYYY-MM-DD HH:MM") */
  lastSlot?: string;
  /** What the last run did, in a line (from Aura's agent loop) */
  lastResult?: string;
}

export const stateKey = (trigger: string) => `trigger_state:${trigger}`;

/** Storage key of the gated triggers the agent server registered (read by /api/automations) */
export const AUTOMATIONS_KEY = 'automations';

const registry = new Map<string, GateOptions>();
let registryPublished = false;

/** Saves the list of gated triggers once per process, on the first check */
async function publishRegistry(): Promise<void> {
  if (registryPublished) return;
  registryPublished = true;
  try {
    // The goal can be a function and is long: the Activity page doesn't need it
    const triggers = [...registry.values()].map(({ run, ...rest }) => ({ ...rest, ...(run && { agentLoop: true }) }));
    await storageSet(AUTOMATIONS_KEY, { startedAt: new Date().toISOString(), triggers });
  } catch (err) {
    registryPublished = false;
    console.error('[automation] Could not save the trigger list:', (err as Error).message);
  }
}

// Settings are read on each check (every minute for daily triggers); a short cache keeps that cheap
let cachedSettings: { value: Settings; at: number } | null = null;
/** Forgets cached settings and saves the trigger list again on the next check (for tests) */
export function clearGateCache(): void {
  cachedSettings = null;
  registryPublished = false;
}

async function currentSettings(): Promise<Settings> {
  if (cachedSettings && Date.now() - cachedSettings.at < 30_000) return cachedSettings.value;
  const value = await getSettings();
  cachedSettings = { value, at: Date.now() };
  return value;
}

/**
 * Whether a daily run is due: it's on or after `target` ("HH:MM") but within the window,
 * on the right weekday, and it hasn't run today
 */
export function dueDaily(
  local: { date: string; time: string; weekday: number },
  target: string,
  lastDay: string | undefined,
  options: { weekday?: number; windowMinutes?: number } = {},
): boolean {
  const start = minutesOf(target);
  const now = minutesOf(local.time);
  if (Number.isNaN(start) || Number.isNaN(now)) return false;
  if (options.weekday !== undefined && local.weekday !== options.weekday) return false;
  if (lastDay === local.date) return false;
  const window = options.windowMinutes ?? 60;
  return now >= start && now < start + window;
}

/** IDs in `current` that aren't in `seen` */
export function unseen(current: string[], seen: string[] | undefined): string[] {
  const known = new Set(seen ?? []);
  return current.filter(id => !known.has(id));
}

/** A trigger `when` check: true only when the user's settings and the outside world want this run */
export function gate(options: GateOptions): () => Promise<boolean> {
  registry.set(options.trigger, options);
  return async () => {
    await publishRegistry();
    const settings = await currentSettings();
    if (triggerSettingOff(options.trigger, settings)) return false;
    if (options.quiet && inQuietHours(settings)) return false;
    if (options.autonomy && settings.autonomousMode !== true) return false;

    const state = await storageGet<GateState>(stateKey(options.trigger)) ?? {};
    const next: GateState = { ...state };
    // Saves what changed (the check time, what was seen, when it ran) and returns the decision
    const finish = async (run: boolean): Promise<boolean> => {
      if (run) next.lastRunAt = new Date().toISOString();
      if (JSON.stringify(next) !== JSON.stringify(state)) await storageSet(stateKey(options.trigger), next);
      return run;
    };

    if (options.inboxCatchUp) {
      // Done in code; never starts an agent run. Does nothing unless a catch-up is running
      const read = await catchUpStep();
      if (read > 0) next.lastRunAt = new Date().toISOString();
      return finish(false);
    }

    if (options.deliverReminders) {
      // Sent in code; never starts an agent run
      const sent = await deliverDueReminders();
      if (sent > 0) next.lastRunAt = new Date().toISOString();
      return finish(false);
    }

    if (options.everyMinutes) {
      const last = Date.parse(state.lastCheckAt ?? '');
      if (!Number.isNaN(last) && Date.now() - last < options.everyMinutes * 60_000) return false;
      next.lastCheckAt = new Date().toISOString();
      if (Number.isNaN(last)) {
        console.log(`  [automation] ${options.trigger}: first check in ${options.everyMinutes} min`);
        return finish(false);
      }
    }

    if (options.runTasks) {
      // Due tasks run in the background (not awaited), so the minute's other checks aren't held up
      const { runDueTask } = await import('./brain/tasks-runner');
      const started = await runDueTask();
      if (started) next.lastRunAt = new Date().toISOString();
      return finish(false);
    }

    if (options.learnFromChats) {
      // Done in code; never starts an agent run. A failed model call is retried at the next check
      const learned = await learnFromConversations().catch(err => {
        console.error('[memory-keeper] Could not learn from chat:', (err as Error).message);
        return 0;
      });
      if (learned > 0) next.lastRunAt = new Date().toISOString();
      return finish(false);
    }

    if (options.dailyAt) {
      const target = /^\d{1,2}:\d{2}$/.test(options.dailyAt) ? options.dailyAt : String(settings[options.dailyAt] ?? '');
      const local = localParts(String(settings.timezone || 'UTC'));
      if (!dueDaily(local, target, state.lastDay, options)) return finish(false);
      next.lastDay = local.date;
    }

    if (options.dailyAtEach) {
      const slot = dueSlot(
        localParts(String(settings.timezone || 'UTC')),
        String(settings[options.dailyAtEach] ?? ''),
        state.lastSlot,
        options.windowMinutes ?? 45,
      );
      if (!slot) return finish(false);
      next.lastSlot = slot;
    }

    if (options.unlessChattedWithinMinutes && await chattedWithin(options.unlessChattedWithinMinutes)) {
      return finish(false);
    }

    if (options.dueScheduledMessages) {
      const messages = await storageGet<Array<{ id: string; status: string; scheduledFor: string }>>('scheduled_messages') ?? [];
      const due = messages
        .filter(m => m.status === 'pending' && Date.parse(m.scheduledFor) <= Date.now())
        .map(m => m.id);
      const fresh = unseen(due, state.seen);
      // Wakes once per message, so a run that fails to mark it sent doesn't repeat every minute
      if (fresh.length === 0) return finish(false);
      next.seen = [...fresh, ...(state.seen ?? [])].slice(0, 500);
    }

    if (options.google || options.newMail || options.upcomingWithinMinutes !== undefined) {
      const tokens = await loadGoogleTokens();
      if (!tokens) return finish(false);

      if (options.newMail || options.upcomingWithinMinutes !== undefined) {
        const accessToken = await getValidGoogleToken(tokens);
        if (!accessToken) return finish(false);
        const current = options.newMail
          ? await unreadInboxIds(accessToken)
          : await upcomingEventIds(accessToken, options.upcomingWithinMinutes!);
        if (current === null) return finish(false);
        const fresh = unseen(current, state.seen);
        if (fresh.length === 0) return finish(false);
        // Remember everything currently there, so the same items don't wake the trigger again
        next.seen = [...fresh, ...(state.seen ?? [])].slice(0, 500);
      }
    }

    if (options.run) {
      const run = options.run;
      next.lastRunAt = new Date().toISOString();
      await finish(false);
      // In the background: a run takes a while, and Kernova waits on this check
      void runInAura(options.trigger, run).catch(err => {
        console.error(`  [aura] ${options.trigger} failed:`, (err as Error).message);
      });
      return false;
    }

    return finish(true);
  };
}

/** Runs a trigger's goal through Aura's agent loop and saves a line about what it did */
async function runInAura(trigger: string, run: NonNullable<GateOptions['run']>): Promise<void> {
  const goal = typeof run.goal === 'function' ? await run.goal() : run.goal;
  if (!goal) return;
  const { runAutonomous } = await import('./brain/autonomous');
  const result = await runAutonomous({ name: trigger, goal, extraTools: run.tools });
  if (!result) return;
  const state = await storageGet<GateState>(stateKey(trigger)) ?? {};
  await storageSet(stateKey(trigger), { ...state, lastResult: result.text.replace(/\s+/g, ' ').slice(0, 200) });
}

/**
 * The time slot ("YYYY-MM-DD HH:MM") due now from a list of local times, or null: the latest time
 * that has passed within `windowMinutes`, if it hasn't run yet
 */
export function dueSlot(local: { date: string; time: string }, times: string, lastSlot: string | undefined, windowMinutes = 45): string | null {
  const now = minutesOf(local.time);
  if (Number.isNaN(now)) return null;
  const due = times.split(/[,\s]+/)
    .map(t => t.trim())
    .filter(t => !Number.isNaN(minutesOf(t)))
    .filter(t => now >= minutesOf(t) && now < minutesOf(t) + windowMinutes)
    .sort((a, b) => minutesOf(b) - minutesOf(a))[0];
  if (!due) return null;
  const slot = `${local.date} ${due.padStart(5, '0')}`;
  return slot === lastSlot ? null : slot;
}

/** Whether the user's latest message in the main chat is from the last `minutes` minutes */
async function chattedWithin(minutes: number): Promise<boolean> {
  try {
    const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';
    const res = await fetch(`${backendUrl}/threads/main-chat/messages?limit=10`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return false;
    const data = await res.json() as { messages?: Array<{ role: string; createdAt?: string; timestamp?: string | number }> };
    const lastUser = [...(data.messages ?? [])].reverse().find(m => m.role === 'user');
    const at = lastUser ? new Date(lastUser.createdAt ?? lastUser.timestamp ?? 0).getTime() : NaN;
    return !Number.isNaN(at) && Date.now() - at < minutes * 60_000;
  } catch {
    return false;
  }
}

/** IDs of unread inbox email from the last 3 days, or null when Gmail can't be reached */
async function unreadInboxIds(accessToken: string): Promise<string[] | null> {
  try {
    const query = encodeURIComponent('in:inbox is:unread newer_than:3d -category:promotions -category:social');
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&q=${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error(`[gate] Gmail check failed: ${res.status}`);
      return null;
    }
    const data = await res.json() as { messages?: Array<{ id: string }> };
    return (data.messages ?? []).map(m => m.id);
  } catch (err) {
    console.error('[gate] Gmail check failed:', (err as Error).message);
    return null;
  }
}

/** IDs (with start times) of primary-calendar events starting within `minutes`, or null on failure */
async function upcomingEventIds(accessToken: string, minutes: number): Promise<string[] | null> {
  try {
    const now = new Date();
    const params = new URLSearchParams({
      timeMin: now.toISOString(),
      timeMax: new Date(now.getTime() + minutes * 60_000).toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '10',
    });
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error(`[gate] Calendar check failed: ${res.status}`);
      return null;
    }
    const data = await res.json() as { items?: Array<{ id: string; start?: { dateTime?: string; date?: string }; status?: string }> };
    return (data.items ?? [])
      .filter(e => e.status !== 'cancelled' && e.start?.dateTime) // all-day events don't need a heads-up
      // A moved event counts as new: its ID includes the start time
      .map(e => `${e.id}@${e.start!.dateTime}`);
  } catch (err) {
    console.error('[gate] Calendar check failed:', (err as Error).message);
    return null;
  }
}

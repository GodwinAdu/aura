/**
 * "What Aura does on its own": each gated trigger described in plain words, whether it's on, when
 * it last ran, and when it runs next. Pure functions (used by /api/automations and tests).
 */

import { localParts, minutesOf, type Settings } from './settings';
import { triggerSettingOff, type GateOptions, type GateState } from './trigger-gates';

export interface AutomationInfo {
  trigger: string;
  label: string;
  about: string;
  icon: string;
  /** "Daily at 07:00", "Every 5 minutes, when there's new email" */
  schedule: string;
  /** on: runs by itself; paused: needs something from the user first; off: turned off in Settings */
  status: 'on' | 'paused' | 'off';
  /** Why it's paused or off, or a condition worth knowing */
  note?: string;
  /** "Next: today at 21:00", "Next check around 07:35" */
  next?: string;
  lastRunAt?: string | null;
  /** Older runs only saved the day */
  lastRunDay?: string | null;
  lastCheckAt?: string | null;
  /** Runs only when a check finds something (new email, an upcoming event) */
  conditional: boolean;
}

const KNOWN: Record<string, { label: string; about: string; icon: string }> = {
  'morning-briefing': { label: 'Morning briefing', about: 'A good-morning message with what matters today', icon: '☀️' },
  'evening-checkin': { label: 'Evening check-in', about: 'One question about your day', icon: '🌙' },
  'weekly-summary': { label: 'Weekly review', about: 'Your week: wins, patterns, one suggestion', icon: '📊' },
  'email-monitor': { label: 'Email watch', about: 'Tells you about important new email and drafts replies', icon: '📧' },
  'email-digest': { label: 'Email digest', about: 'What in your inbox still needs you', icon: '📬' },
  'calendar-prep': { label: 'Meeting prep', about: 'A heads-up before events, with useful context', icon: '📅' },
  'proactive-check': { label: 'Nudges', about: 'Speaks up when a goal, habit or deadline needs attention', icon: '💡' },
  'context-bridge': { label: 'Context for what\'s next', about: 'Connects email, calendar and notes before meetings', icon: '🧩' },
  'life-patterns': { label: 'Life patterns', about: 'Insights from your habits, mood and sleep', icon: '📈' },
  'smart-scheduler': { label: 'Calendar planning', about: 'Spots packed days and missing focus time', icon: '🗓️' },
  'financial-awareness': { label: 'Money watch', about: 'Unusual charges, price changes and bills due', icon: '💰' },
  'social-awareness': { label: 'People & birthdays', about: 'Birthdays, follow-ups and people to catch up with', icon: '🎂' },
  'scheduled-sender': { label: 'Scheduled messages', about: 'Sends the messages you scheduled', icon: '📨' },
  'reminders': { label: 'Reminders', about: 'A message and a phone notification at the time you asked', icon: '⏰' },
  'memory-keeper': { label: 'Learning about you', about: 'Saves lasting facts from your chats to Memory', icon: '🧠' },
  'day-check-in': { label: 'Check-ins through the day', about: 'One gentle question about your day, so you can share what is going on', icon: '💛' },
  'task-runner': { label: 'Background tasks', about: 'Works on the tasks you hand Aura and messages you the result', icon: '🧵' },
  'inbox-catchup': { label: 'Inbox catch-up', about: 'Reads your unread email when you ask, then sends one summary', icon: '📥' },
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "5 minutes", "1 hour", "6 hours" */
export function formatMinutes(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

const needsGoogle = (o: GateOptions) => Boolean(o.google || o.newMail || o.upcomingWithinMinutes !== undefined);

function dailyTarget(options: GateOptions, settings: Settings): string {
  if (!options.dailyAt) return '';
  return /^\d{1,2}:\d{2}$/.test(options.dailyAt) ? options.dailyAt : String(settings[options.dailyAt] ?? '');
}

/** When the next daily run is, in words */
function nextDaily(options: GateOptions, target: string, state: GateState, timeZone: string, now: Date): string {
  const local = localParts(timeZone, now);
  const start = minutesOf(target);
  const current = minutesOf(local.time);
  const window = options.windowMinutes ?? 60;
  const ranToday = state.lastDay === local.date;
  const rightDay = options.weekday === undefined || local.weekday === options.weekday;
  if (rightDay && !ranToday && current < start) return `today at ${target}`;
  if (rightDay && !ranToday && current < start + window) return 'any minute now';
  if (options.weekday === undefined) return `tomorrow at ${target}`;
  const daysAhead = ((options.weekday - local.weekday + 7) % 7) || 7;
  return daysAhead === 1 ? `tomorrow at ${target}` : `${DAY_NAMES[options.weekday]} at ${target}`;
}

/** When the next `everyMinutes` check is, in words */
function nextCheck(options: GateOptions, state: GateState, timeZone: string, now: Date): string {
  const last = Date.parse(state.lastCheckAt ?? '');
  if (Number.isNaN(last)) return `about ${formatMinutes(options.everyMinutes!)} after Aura starts`;
  const due = new Date(last + options.everyMinutes! * 60_000);
  if (due.getTime() <= now.getTime()) return 'any minute now';
  const at = localParts(timeZone, due);
  return at.date === localParts(timeZone, now).date ? `around ${at.time}` : `tomorrow around ${at.time}`;
}

export function describeAutomation(
  options: GateOptions,
  settings: Settings,
  state: GateState,
  context: { now: Date; googleConnected: boolean; nextReminder?: string },
): AutomationInfo {
  const known = KNOWN[options.trigger];
  const timeZone = String(settings.timezone || 'UTC');
  const target = dailyTarget(options, settings);

  let schedule: string;
  if (options.dailyAt) {
    schedule = options.weekday !== undefined ? `${DAY_NAMES[options.weekday]}s at ${target}` : `Daily at ${target || '(no time set)'}`;
  } else if (options.everyMinutes) {
    schedule = `Every ${formatMinutes(options.everyMinutes)}`.replace('Every 1 hour', 'Every hour');
  } else if (options.dueScheduledMessages) {
    schedule = 'Whenever a scheduled message is due';
  } else if (options.deliverReminders) {
    schedule = 'Whenever a reminder is due';
  } else if (options.inboxCatchUp) {
    schedule = 'When you ask Aura to go through your inbox';
  } else if (options.dailyAtEach) {
    const times = String(settings[options.dailyAtEach] ?? '').split(/[,\s]+/).filter(t => !Number.isNaN(minutesOf(t)));
    schedule = times.length ? `Daily at ${times.join(', ')}` : 'No times set';
  } else if (options.runTasks) {
    schedule = 'Whenever a task you gave Aura is due';
  } else {
    schedule = 'Every minute';
  }
  if (options.newMail) schedule += ', when there\'s new email';
  if (options.learnFromChats) schedule += ', when you\'ve written something new';
  if (options.unlessChattedWithinMinutes) schedule += ', unless you\'ve just been chatting';
  if (options.upcomingWithinMinutes !== undefined) schedule += `, for events in the next ${formatMinutes(options.upcomingWithinMinutes)}`;

  const info: AutomationInfo = {
    trigger: options.trigger,
    label: known?.label ?? options.trigger.replace(/-/g, ' ').replace(/^\w/, c => c.toUpperCase()),
    about: known?.about ?? '',
    icon: known?.icon ?? '⚙️',
    schedule,
    status: 'on',
    lastRunAt: state.lastRunAt ?? null,
    lastRunDay: state.lastRunAt ? null : state.lastDay ?? null,
    lastCheckAt: state.lastCheckAt ?? null,
    conditional: Boolean(options.newMail || options.upcomingWithinMinutes !== undefined || options.learnFromChats),
  };

  if (triggerSettingOff(options.trigger, settings)) {
    return { ...info, status: 'off', note: 'Turned off in Settings' };
  }
  if (options.autonomy && settings.autonomousMode !== true) {
    return { ...info, status: 'paused', note: 'Needs Autonomous mode (Settings)' };
  }
  if (needsGoogle(options) && !context.googleConnected) {
    return { ...info, status: 'paused', note: 'Connect Google in Settings' };
  }
  if (options.dailyAt && Number.isNaN(minutesOf(target))) {
    return { ...info, status: 'paused', note: 'Set a time for it in Settings' };
  }

  if (options.quiet && settings.quietModeEnabled) {
    info.note = `Not during quiet hours (${settings.quietModeStart || '23:00'}–${settings.quietModeEnd || '07:00'})`;
  }
  if (options.dailyAt) {
    info.next = `Next: ${nextDaily(options, target, state, timeZone, context.now)}`;
  } else if (options.deliverReminders && context.nextReminder) {
    info.next = `Next: ${context.nextReminder}`;
  } else if (options.everyMinutes) {
    info.next = `${info.conditional ? 'Next check' : 'Next:'} ${nextCheck(options, state, timeZone, context.now)}`;
  }
  return info;
}

const ORDER = { on: 0, paused: 1, off: 2 } as const;

/** On first, then the ones waiting on the user, then the switched-off ones */
export function sortAutomations(list: AutomationInfo[]): AutomationInfo[] {
  return [...list].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
}

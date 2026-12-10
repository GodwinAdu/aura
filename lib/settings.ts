/**
 * User settings — one place for the defaults and for reading and changing them.
 *
 * The settings API route and Aura's tools both use this module (tools read storage directly
 * instead of calling the web app, so they work whether or not the app is running).
 */

import { storageGet, storageGetChecked, storageSet } from './storage';

export const DEFAULT_SETTINGS = {
  // User profile
  userName: '',
  userEmail: '',
  language: 'en',
  // Behavior
  responseStyle: 'casual',
  maxResponseLength: 'medium',
  proactiveSuggestions: true,
  confirmDestructive: true,
  autonomousMode: false,
  maxDailyActions: 50,
  model: 'gpt-4o',
  temperature: 0.7,
  // Triggers on/off
  dailyBriefingEnabled: true,
  weeklyReviewEnabled: true,
  emailDigestEnabled: true,
  financialAwarenessEnabled: true,
  lifePatternsEnabled: true,
  socialAwarenessEnabled: true,
  smartSchedulerEnabled: true,
  contextBridgeEnabled: true,
  scheduledSenderEnabled: true,
  learnFromChats: true,
  // Currency code for money the user mentions (e.g., "GHS"); empty until they say
  currency: '',
  // UI
  theme: 'dark',
  // Accessibility: voice-first (for people who can't see the screen well). Aura reads every reply and
  // its own messages aloud, writes for the ear, and the chat offers one big "Talk to Aura" button
  voiceFirst: false,
  // How fast Aura speaks: 0.75 (slower) to 2 (much faster; screen-reader users often like fast)
  voiceSpeed: 1,
  // Gmail permissions
  google_readInbox: true,
  google_sendEmail: true,
  google_archiveEmail: false,
  google_deleteEmail: false,
  google_autoReadInbox: false,
  google_autoSendEmail: false,
  google_autoArchive: false,
  google_autoDeleteEmail: false,
  // Calendar permissions
  google_readCalendar: true,
  google_createEvent: true,
  google_deleteEvent: false,
  google_autoCreateEvent: false,
  google_autoDeleteEvent: false,
  // Tasks, Contacts, Drive: off until the user turns them on (and allows them in Google)
  google_tasks: false,
  google_contacts: false,
  google_drive: false,
  // GitHub permissions
  github_readRepos: true,
  github_writeRepos: false,
  github_manageIssues: false,
  // Notion permissions
  notion_read: true,
  notion_write: false,
  // Slack permissions
  slack_read: true,
  slack_write: false,
  slack_sendMessage: false,
  // WhatsApp permissions
  whatsapp_read: true,
  whatsapp_send: false,
  // Talk to Aura on WhatsApp: the user's own number (digits with country code), and whether what
  // Aura sends on its own (check-ins, briefings, reminders) goes there too
  whatsappNumber: '',
  whatsappMirror: true,
  // Schedule
  timezone: 'Africa/Accra',
  morningBriefing: '07:00',
  eveningCheckin: '21:00',
  // Gentle questions through the day so the user can share what's going on (day journal)
  dayCheckinsEnabled: true,
  dayCheckinTimes: '09:30, 12:00, 14:30, 17:00, 19:00',
  quietModeEnabled: false,
  quietModeStart: '23:00',
  quietModeEnd: '07:00',
  // Notifications
  notifyInApp: true,
  notifyEmail: false,
  notifyOnAction: true,
  notifyOnApproval: true,
  notifyOnError: true,
  // Privacy
  storeConversations: true,
  storeMemories: true,
  dataRetentionDays: 0,
  // Limits
  dailyActionLimit: 50,
  monthlyTokenBudget: 1000000,
  pauseOnLimit: true,
};

export type Settings = typeof DEFAULT_SETTINGS & Record<string, unknown>;
export type SettingKey = keyof typeof DEFAULT_SETTINGS;

/** The user's settings (defaults for anything not set) */
export async function getSettings(): Promise<Settings> {
  const saved = await storageGet<Record<string, unknown>>('settings');
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

/**
 * The user's settings, or null when they can't be read (database down). Permission checks
 * use this so a failed read never counts as permission.
 */
export async function getSettingsChecked(): Promise<Settings | null> {
  const { ok, value } = await storageGetChecked<Record<string, unknown>>('settings');
  return ok ? { ...DEFAULT_SETTINGS, ...(value || {}) } : null;
}

/** Saves changes to the settings and returns the result */
export async function updateSettings(updates: Record<string, unknown>): Promise<Settings> {
  const current = await getSettings();
  const merged = { ...current, ...updates };
  await storageSet('settings', merged);
  return merged;
}

/** The time of day ("HH:MM") in a time zone, falling back to the server's zone for unknown names */
export function timeOfDay(timeZone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  } catch {
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The local date ("YYYY-MM-DD"), time ("HH:MM"), and weekday (0 = Sunday) in a time zone */
export function localParts(timeZone: string, now = new Date()): { date: string; time: string; weekday: number; weekdayName: string } {
  let zone = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
  } catch {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const short = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' }).format(now);
  const weekdayName = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long' }).format(now);
  return { date, time: timeOfDay(zone, now), weekday: WEEKDAYS.indexOf(short), weekdayName };
}

/** Minutes since midnight for "HH:MM" (NaN when it isn't a time) */
export function minutesOf(time: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return NaN;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : NaN;
}

/** Whether it's currently quiet hours for the user (in their time zone; the window may cross midnight) */
export function inQuietHours(settings: Settings, now = new Date()): boolean {
  if (!settings.quietModeEnabled) return false;
  const start = String(settings.quietModeStart || '23:00');
  const end = String(settings.quietModeEnd || '07:00');
  const current = timeOfDay(String(settings.timezone || 'UTC'), now);
  if (start === end) return false;
  return start < end ? current >= start && current < end : current >= start || current < end;
}

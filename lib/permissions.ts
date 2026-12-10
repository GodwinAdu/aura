/**
 * Permissions for Aura's integration tools, enforced in code (not left to the model).
 *
 * - Requests you make in chat need the action's permission (Settings → Integrations).
 * - Autonomous runs (triggers: email monitor, briefings, ...) also need Autonomous mode, and
 *   sending, organizing, or deleting needs its "auto" permission too (e.g. Auto-send email).
 * - If the settings can't be read, nothing is allowed.
 *
 * Tools learn whether a run is autonomous from Kernova (ctx.autonomous, framework 2.0.1+). On an
 * older framework that doesn't say, every action needs Autonomous mode, as before.
 */

import { getSettingsChecked, type Settings } from './settings';

export type Service = 'gmail' | 'calendar' | 'github' | 'notion' | 'slack' | 'whatsapp' | 'spotify' | 'tasks' | 'linear' | 'home' | 'contacts' | 'drive' | 'twilio' | 'todoist' | 'youtube' | 'photos' | 'plaid';

interface Rule {
  /** Settings that must all be on */
  require: string[];
  /** Extra setting autonomous runs need */
  auto?: string;
  /** What the action does, for messages */
  label: string;
}

/** Each action's rule. Actions not listed get the service's `default` rule (the strictest) */
const RULES: Record<Service, { actions: Record<string, Rule>; default: Rule }> = (() => {
  const group = (actions: string[], rule: Rule) => Object.fromEntries(actions.map(a => [a, rule]));
  const gmailSend: Rule = { require: ['google_sendEmail'], auto: 'google_autoSendEmail', label: 'Sending email' };
  const gmailDelete: Rule = { require: ['google_deleteEmail'], auto: 'google_autoDeleteEmail', label: 'Deleting email' };
  const calendarDelete: Rule = { require: ['google_deleteEvent'], auto: 'google_autoDeleteEvent', label: 'Deleting calendar events' };
  const githubWrite: Rule = { require: ['github_writeRepos'], label: 'Changing GitHub repositories' };
  const notionWrite: Rule = { require: ['notion_write'], label: 'Writing to Notion' };
  const slackSend: Rule = { require: ['slack_sendMessage'], label: 'Sending Slack messages' };
  const whatsappSend: Rule = { require: ['whatsapp_send'], label: 'Sending WhatsApp messages' };
  const spotifyControl: Rule = { require: ['spotify_control'], label: 'Controlling Spotify playback' };
  const tasksWrite: Rule = { require: ['google_tasks'], label: 'Managing Google Tasks' };
  const linearWrite: Rule = { require: ['linear_write'], label: 'Managing Linear issues' };
  const homeControl: Rule = { require: ['home_control'], label: 'Controlling smart home' };
  const contactsWrite: Rule = { require: ['google_contacts'], label: 'Managing contacts' };
  const driveWrite: Rule = { require: ['google_drive'], label: 'Managing Google Drive files' };
  const twilioSend: Rule = { require: ['twilio_send'], label: 'Sending SMS/calls via Twilio' };
  const todoistWrite: Rule = { require: ['todoist_write'], label: 'Managing Todoist tasks' };
  const youtubeRead: Rule = { require: ['youtube_read'], label: 'Accessing YouTube Music' };
  const photosRead: Rule = { require: ['google_photos'], label: 'Accessing Google Photos' };
  const plaidRead: Rule = { require: ['plaid_read'], label: 'Accessing banking data' };
  return {
    gmail: {
      actions: {
        ...group(['inbox', 'search', 'read', 'newUnread', 'categorize', 'smartCleanup'], { require: ['google_readInbox'], label: 'Reading your inbox' }),
        ...group(['send', 'reply', 'forward'], gmailSend),
        ...group(['archive', 'unarchive', 'star', 'unstar', 'markRead', 'markUnread', 'label', 'unlabel', 'batchArchive', 'batchRead'],
          { require: ['google_archiveEmail'], auto: 'google_autoArchive', label: 'Organizing email' }),
        ...group(['delete', 'trash', 'untrash', 'spam', 'batchDelete', 'batchTrash', 'trashMatching', 'deleteMatching'], gmailDelete),
      },
      default: gmailDelete,
    },
    calendar: {
      actions: {
        ...group(['today', 'upcoming', 'search', 'free', 'get', 'listCalendars'], { require: ['google_readCalendar'], label: 'Reading your calendar' }),
        ...group(['create', 'update', 'move'], { require: ['google_createEvent'], auto: 'google_autoCreateEvent', label: 'Creating and changing calendar events' }),
        delete: calendarDelete,
      },
      default: calendarDelete,
    },
    github: {
      actions: {
        ...group(['repos', 'issues', 'pullRequests', 'searchCode', 'notifications', 'profile', 'commits'], { require: ['github_readRepos'], label: 'Reading GitHub' }),
        ...group(['createPR', 'star'], githubWrite),
        createIssue: { require: ['github_writeRepos', 'github_manageIssues'], label: 'Creating GitHub issues' },
      },
      default: githubWrite,
    },
    notion: {
      actions: {
        ...group(['search', 'getPage', 'getDatabase', 'queryDatabase', 'getBlocks'], { require: ['notion_read'], label: 'Reading Notion' }),
        ...group(['createPage', 'updatePage', 'createDatabase', 'addBlock'], notionWrite),
      },
      default: notionWrite,
    },
    slack: {
      actions: {
        ...group(['channels', 'messages', 'searchMessages', 'getProfile', 'threads', 'listUsers'], { require: ['slack_read'], label: 'Reading Slack' }),
        ...group(['setStatus', 'react'], { require: ['slack_write'], label: 'Changing Slack' }),
        ...group(['sendMessage', 'directMessage'], slackSend),
      },
      default: slackSend,
    },
    whatsapp: {
      actions: {
        ...group(['getMessages', 'getContacts', 'getProfile'], { require: ['whatsapp_read'], label: 'Reading WhatsApp' }),
        ...group(['sendMessage', 'sendTemplate', 'sendMedia', 'markRead'], whatsappSend),
      },
      default: whatsappSend,
    },
    spotify: {
      actions: {
        ...group(['nowPlaying', 'queue', 'search', 'playlists', 'playlist', 'recommendations', 'recentlyPlayed', 'topTracks', 'topArtists', 'devices'], { require: ['spotify_read'], label: 'Reading Spotify' }),
        ...group(['play', 'pause', 'next', 'previous', 'seek', 'volume', 'shuffle', 'repeat', 'addToQueue', 'transfer'], spotifyControl),
      },
      default: spotifyControl,
    },
    tasks: {
      actions: {
        ...group(['lists', 'tasks', 'get'], { require: ['google_tasks'], label: 'Reading Google Tasks' }),
        ...group(['create', 'update', 'complete', 'uncomplete', 'delete', 'move', 'createList', 'deleteList', 'clear'], tasksWrite),
      },
      default: tasksWrite,
    },
    linear: {
      actions: {
        ...group(['issues', 'issue', 'myIssues', 'search', 'projects', 'cycles', 'teams'], { require: ['linear_read'], label: 'Reading Linear' }),
        ...group(['createIssue', 'updateIssue'], linearWrite),
      },
      default: linearWrite,
    },
    home: {
      actions: {
        ...group(['states', 'state', 'scenes', 'automations', 'services'], { require: ['home_read'], label: 'Reading smart home status' }),
        ...group(['turnOn', 'turnOff', 'toggle', 'setLight', 'setClimate', 'activateScene', 'triggerAutomation', 'callService'], homeControl),
      },
      default: homeControl,
    },
    contacts: {
      actions: {
        ...group(['list', 'search', 'get', 'groups', 'birthdays'], { require: ['google_contacts'], label: 'Reading contacts' }),
        ...group(['create', 'update', 'delete'], contactsWrite),
      },
      default: contactsWrite,
    },
    drive: {
      actions: {
        ...group(['list', 'search', 'get', 'read', 'export'], { require: ['google_drive'], label: 'Reading Google Drive' }),
        ...group(['create', 'createFolder', 'update', 'delete', 'share', 'move', 'copy'], driveWrite),
      },
      default: driveWrite,
    },
    twilio: {
      actions: {
        ...group(['listMessages', 'getMessage', 'listCalls'], { require: ['twilio_read'], label: 'Reading Twilio messages' }),
        ...group(['sendSms', 'sendWhatsApp', 'makeCall'], twilioSend),
      },
      default: twilioSend,
    },
    todoist: {
      actions: {
        ...group(['tasks', 'task', 'projects', 'labels'], { require: ['todoist_read'], label: 'Reading Todoist' }),
        ...group(['createTask', 'updateTask', 'completeTask', 'reopenTask', 'deleteTask', 'createProject', 'createLabel'], todoistWrite),
      },
      default: todoistWrite,
    },
    youtube: {
      actions: {
        ...group(['search', 'playlists', 'playlist', 'likedSongs', 'channel'], youtubeRead),
      },
      default: youtubeRead,
    },
    photos: {
      actions: {
        ...group(['list', 'search', 'albums', 'album', 'get', 'memories'], photosRead),
      },
      default: photosRead,
    },
    plaid: {
      actions: {
        ...group(['accounts', 'balances', 'transactions', 'spending', 'categories', 'recurring'], plaidRead),
      },
      default: plaidRead,
    },
  };
})();

/** Human names for settings, for messages that tell the user what to turn on */
const SETTING_NAMES: Record<string, string> = {
  autonomousMode: 'Autonomous mode',
  google_readInbox: 'Read inbox', google_sendEmail: 'Send email', google_archiveEmail: 'Archive & organize email',
  google_deleteEmail: 'Delete email', google_autoSendEmail: 'Auto-send email', google_autoArchive: 'Auto-archive',
  google_autoDeleteEmail: 'Auto-delete email', google_readCalendar: 'Read calendar', google_createEvent: 'Create events',
  google_deleteEvent: 'Delete events', google_autoCreateEvent: 'Auto-create events', google_autoDeleteEvent: 'Auto-delete events',
  google_tasks: 'Google Tasks', google_contacts: 'Google Contacts', google_drive: 'Google Drive', google_photos: 'Google Photos',
  github_readRepos: 'Read GitHub repos', github_writeRepos: 'Write to GitHub repos', github_manageIssues: 'Manage GitHub issues',
  notion_read: 'Read Notion', notion_write: 'Write to Notion', slack_read: 'Read Slack', slack_write: 'Change Slack',
  slack_sendMessage: 'Send Slack messages', whatsapp_read: 'Read WhatsApp', whatsapp_send: 'Send WhatsApp messages',
  spotify_read: 'Read Spotify', spotify_control: 'Control Spotify playback',
  linear_read: 'Read Linear', linear_write: 'Manage Linear issues',
  home_read: 'Read smart home', home_control: 'Control smart home',
  twilio_read: 'Read Twilio messages', twilio_send: 'Send SMS/calls',
  todoist_read: 'Read Todoist', todoist_write: 'Manage Todoist tasks',
  youtube_read: 'Access YouTube Music',
  plaid_read: 'Access banking data',
};

export type PermissionResult =
  | { allowed: true }
  | {
    allowed: false; error: string; blocked: true; setting?: string;
    /** Allowed when the user asks, just not on Aura's own: the step can wait for their OK */
    askFirst?: true;
    /** What the step is ("Deleting emails") */
    label?: string;
  };

/** The run a tool is called for, from Kernova's tool context */
export interface RunContext {
  /** True for trigger runs, false for requests; undefined on frameworks before 2.0.1 */
  autonomous?: boolean;
  trigger?: string;
}

/** Whether a tool action may run, and if not, a message saying which setting to turn on */
export async function checkPermission(service: Service, action: string, ctx: RunContext): Promise<PermissionResult> {
  const settings = await getSettingsChecked();
  if (!settings) {
    return { allowed: false, blocked: true, error: "I couldn't read your settings, so I didn't do this. Try again in a moment." };
  }
  return decide(settings, service, action, ctx);
}

/** The permission decision for given settings (exported for tests) */
export function decide(settings: Settings, service: Service, action: string, ctx: RunContext): PermissionResult {
  const rules = RULES[service];
  const rule = rules.actions[action] ?? rules.default;
  const on = (key: string) => settings[key] === true;
  const deny = (setting: string, why: string): PermissionResult => ({
    allowed: false,
    blocked: true,
    setting,
    error: `${why} Turn on "${SETTING_NAMES[setting] ?? setting}" in Settings to allow it.`,
  });

  // Unknown run type (older framework): keep the old rule that every action needs Autonomous mode
  const autonomous = ctx.autonomous;
  if (autonomous !== false && !on('autonomousMode')) {
    return deny('autonomousMode', autonomous
      ? `${rule.label} on my own is off.`
      : `${rule.label} needs Autonomous mode.`);
  }

  for (const key of rule.require) {
    if (!on(key)) return deny(key, `${rule.label} is turned off.`);
  }

  if (autonomous && rule.auto && !on(rule.auto)) {
    return {
      allowed: false,
      blocked: true,
      setting: rule.auto,
      error: `${rule.label} without asking you first is turned off, so I'll leave this for you.`,
      askFirst: true,
      label: rule.label,
    };
  }

  return { allowed: true };
}

/** Settings that give Aura more power; only you can turn these on (in Settings), not Aura itself */
export function isPowerSetting(key: string): boolean {
  return key === 'autonomousMode'
    || /^(google|github|notion|slack|whatsapp|spotify|linear|home|twilio|todoist|youtube|plaid)_/.test(key)
    || ['maxDailyActions', 'dailyActionLimit', 'monthlyTokenBudget', 'pauseOnLimit', 'confirmDestructive'].includes(key);
}

/** Whether changing a power setting from `current` to `next` gives Aura more power */
export function loosens(key: string, current: unknown, next: unknown): boolean {
  if (key === 'pauseOnLimit' || key === 'confirmDestructive') return current !== false && next === false;
  if (typeof next === 'boolean') return next === true && current !== true;
  if (typeof next === 'number') return typeof current !== 'number' || next > current;
  return true;
}

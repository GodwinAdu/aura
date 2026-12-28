/**
 * The tools Aura's agent loop can use, grouped so each model call only carries the ones it needs.
 *
 * Sending all ~55 tools with every message made replies slower, cost more, and led the model to
 * pick the wrong tool. Now a request gets the CORE tools, plus the groups its words point to
 * (email, calendar, money...), and the model can ask for any other group with `load-tools`.
 *
 * Tools run here directly, with the same argument checks Kernova uses (prepareArguments) and the
 * same context shape (log, env, autonomous, trigger), so each tool's permission checks still apply.
 */

import { prepareArguments } from '@kernova/framework';
import { availableTools } from '../integrations';

import adaptiveStyle from '../../agents/tools/adaptive-style';
import backgroundTask from '../../agents/tools/background-task';
import calculate from '../../agents/tools/calculate';
import careerTracker from '../../agents/tools/career-tracker';
import clipboard from '../../agents/tools/clipboard';
import codeHelper from '../../agents/tools/code-helper';
import companionContext from '../../agents/tools/companion-context';
import contentCreator from '../../agents/tools/content-creator';
import crossContext from '../../agents/tools/cross-context';
import dayLog from '../../agents/tools/day-log';
import draftMessage from '../../agents/tools/draft-message';
import draftReply from '../../agents/tools/draft-reply';
import entityExtractor from '../../agents/tools/entity-extractor';
import github from '../../agents/tools/github';
import gmail from '../../agents/tools/gmail';
import googleCalendar from '../../agents/tools/google-calendar';
import googleContacts from '../../agents/tools/google-contacts';
import googleDrive from '../../agents/tools/google-drive';
import googleTasks from '../../agents/tools/google-tasks';
import homeAssistant from '../../agents/tools/home-assistant';
import inbox from '../../agents/tools/inbox';
import lifeAutomation from '../../agents/tools/life-automation';
import lifeIntelligence from '../../agents/tools/life-intelligence';
import linear from '../../agents/tools/linear';
import location from '../../agents/tools/location';
import logExpense from '../../agents/tools/log-expense';
import manageCalendar from '../../agents/tools/manage-calendar';
import manageContacts from '../../agents/tools/manage-contacts';
import manageDocuments from '../../agents/tools/manage-documents';
import manageGoals from '../../agents/tools/manage-goals';
import manageRules from '../../agents/tools/manage-rules';
import manageSettings from '../../agents/tools/manage-settings';
import moodJournal from '../../agents/tools/mood-journal';
import news from '../../agents/tools/news';
import notifyUser from '../../agents/tools/notify-user';
import notion from '../../agents/tools/notion';
import photos from '../../agents/tools/photos';
import plaid from '../../agents/tools/plaid';
import saveNote from '../../agents/tools/save-note';
import scheduledMessages from '../../agents/tools/scheduled-messages';
import scripture from '../../agents/tools/scripture';
import searchNotes from '../../agents/tools/search-notes';
import sendEmail from '../../agents/tools/send-email';
import setReminder from '../../agents/tools/set-reminder';
import slack from '../../agents/tools/slack';
import smartSummary from '../../agents/tools/smart-summary';
import spotify from '../../agents/tools/spotify';
import temporalIntelligence from '../../agents/tools/temporal-intelligence';
import timeZone from '../../agents/tools/time-zone';
import todoist from '../../agents/tools/todoist';
import trackHabit from '../../agents/tools/track-habit';
import twilio from '../../agents/tools/twilio';
import voiceMemo from '../../agents/tools/voice-memo';
import weather from '../../agents/tools/weather';
import whatsapp from '../../agents/tools/whatsapp';
import youtubeMusic from '../../agents/tools/youtube-music';
import approvals from '../../agents/tools/approvals';
import { describeCall, queueApproval } from '../approvals';

export interface AuraTool {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
  execute: (params: any, ctx: any) => Promise<unknown>;
}

const ALL: AuraTool[] = [
  adaptiveStyle, backgroundTask, calculate, careerTracker, clipboard, codeHelper, companionContext, contentCreator, crossContext,
  dayLog, draftMessage, draftReply, entityExtractor, github, gmail, googleCalendar, googleContacts, googleDrive,
  googleTasks, homeAssistant, inbox, lifeAutomation, lifeIntelligence, linear, location, logExpense, manageCalendar,
  manageContacts, manageDocuments, manageGoals, manageRules, manageSettings, moodJournal, news, notifyUser, notion,
  photos, plaid, saveNote, scheduledMessages, scripture, searchNotes, sendEmail, setReminder, slack, smartSummary,
  spotify, temporalIntelligence, timeZone, todoist, trackHabit, twilio, voiceMemo, weather, whatsapp,
  youtubeMusic, approvals,
] as AuraTool[];

/** Kernova's own tools: free web search, and reading a page as text. Run by Kernova (ToolRunContext.useTool) */
const BUILT_IN: AuraTool[] = [
  {
    name: 'web-search',
    description: 'Search the web for current, real-time information. Returns titles, URLs, and content snippets.',
    parameters: { query: { type: 'string', description: 'The search query', required: true } },
    execute: ({ query }, ctx) => ctx.useTool('web-search', { query }),
  },
  {
    name: 'web-read',
    description: 'Read a web page as clean text: a search result worth reading in full, or a link the user sent.',
    parameters: { url: { type: 'string', description: 'The address of the page', required: true } },
    execute: ({ url }, ctx) => ctx.useTool('web-read', { url }),
  },
];

const BY_NAME = new Map([...ALL, ...BUILT_IN].map(t => [t.name, t]));

/** Always offered: what a caring personal assistant reaches for in almost any conversation */
export const CORE_TOOLS = [
  'save-note', 'search-notes', 'manage-rules', 'day-log', 'set-reminder', 'background-task',
  'google-calendar', 'gmail', 'web-search', 'web-read', 'weather', 'calculate', 'time-zone', 'manage-settings', 'approvals',
];

/**
 * The everyday tools on free models, whose free tiers count tokens per minute (Groq: 8,000). The
 * rest of CORE_TOOLS come in with the words that call for them, or with load-tools.
 */
export const LEAN_TOOLS = ['save-note', 'search-notes', 'manage-rules', 'day-log', 'set-reminder', 'web-search', 'web-read', 'weather'];

/** What a run with nobody waiting also needs on free models */
const LEAN_AUTONOMOUS_TOOLS = [...LEAN_TOOLS, 'companion-context', 'notify-user'];

/** Groups the model can load, and the words in a request that load them up front */
export const TOOL_GROUPS: Record<string, { tools: string[]; words: RegExp; about: string }> = {
  everyday: {
    tools: ['background-task', 'calculate', 'time-zone', 'manage-settings', 'approvals'],
    words: /\d\s*[-+*x×/÷%]|\b(times|plus|minus|divided|percent|calculate|how much|time ?zones?|time in|every|later|settings?|turn (it |this |that )?(on|off)|autonomous|permissions?|approv\w*|go ahead)\b/i,
    about: 'Work done later or on repeat, exact sums, time zones, Aura\'s settings, and actions waiting for a yes or no',
  },
  email: {
    tools: ['gmail', 'inbox', 'draft-reply', 'send-email', 'draft-message'],
    words: /\b(e-?mails?|inbox|mail|repl(y|ies)|unread|newsletter|archive|draft|forward|send)\b/i,
    about: 'Gmail in depth: inbox triage, drafts with Send buttons, sending email',
  },
  calendar: {
    tools: ['google-calendar', 'manage-calendar', 'temporal-intelligence', 'google-tasks'],
    words: /\b(calendar|meeting|schedule|event|free|busy|book|appointment|tomorrow|week|plan my|deep work|tasks?)\b/i,
    about: 'Calendar, scheduling, Google Tasks, and the user\'s energy and focus rhythms',
  },
  life: {
    tools: ['manage-goals', 'track-habit', 'mood-journal', 'life-automation', 'life-intelligence', 'cross-context', 'temporal-intelligence', 'smart-summary'],
    words: /\b(goals?|habits?|streak|mood|feel(ing)?|tired|stress|energy|sleep|exercise|workout|routine|pattern|progress|journal|review)\b/i,
    about: 'Goals, habits, mood and energy, life patterns, cross-domain insights',
  },
  people: {
    tools: ['manage-contacts', 'google-contacts', 'entity-extractor', 'draft-message'],
    words: /\b(contacts?|friend|family|mom|dad|mother|father|wife|husband|brother|sister|birthday|anniversary|call|text|message|phone number)\b/i,
    about: 'The people in the user\'s life: contacts, birthdays, drafting messages',
  },
  money: {
    tools: ['log-expense', 'plaid'],
    words: /\b(spent|spend|spending|expenses?|budget|money|paid|pay|cost|bank|balance|transactions?|bills?|savings?|cedis?|ghs|usd|\$)\b/i,
    about: 'Expenses, budgets, bank balances and transactions',
  },
  work: {
    tools: ['github', 'linear', 'notion', 'slack', 'todoist', 'google-tasks', 'google-drive', 'manage-documents', 'code-helper', 'career-tracker', 'content-creator'],
    words: /\b(github|repo|pull request|pr|issue|linear|notion|slack|todoist|drive|docs?|document|code|bug|deploy|career|job|interview|blog|post|write)\b/i,
    about: 'Work tools: GitHub, Linear, Notion, Slack, Todoist, Drive, documents, code, career, writing',
  },
  messaging: {
    tools: ['whatsapp', 'twilio', 'scheduled-messages', 'notify-user'],
    words: /\b(whatsapp|sms|text (him|her|them)|call (him|her|them)|schedule a message|send later)\b/i,
    about: 'WhatsApp, SMS and calls, messages scheduled for later',
  },
  home: {
    tools: ['home-assistant', 'spotify', 'youtube-music', 'location', 'photos'],
    words: /\b(lights?|fan|thermostat|ac|home|music|song|play|pause|spotify|playlist|youtube|near me|where am i|photos?|pictures?)\b/i,
    about: 'Smart home, music, places nearby, photos',
  },
  knowledge: {
    tools: ['web-search', 'web-read', 'news', 'smart-summary'],
    words: /\b(news|latest|headlines|research|look up|search|what is|who is|explain|summari[sz]e)\b/i,
    about: 'Web research, news, summaries',
  },
  notes: {
    tools: ['manage-documents', 'voice-memo', 'clipboard', 'adaptive-style'],
    words: /\b(notes?|memo|voice|clipboard|saved|document)\b/i,
    about: 'Documents, voice memos, clipboard, adapting how Aura writes for the user',
  },
  faith: {
    tools: ['scripture'],
    words: /\b(bible|scripture|verse|pray(er)?|church|meeting prep|ministry|devotional|faith|god|jehovah)\b/i,
    about: 'Bible reading, verses, prayer and ministry',
  },
};

/** What autonomous runs (check-ins, briefings, email triage) can use */
export const AUTONOMOUS_TOOLS = [
  ...CORE_TOOLS, 'companion-context', 'notify-user', 'draft-reply', 'draft-message', 'send-email', 'inbox', 'manage-calendar',
  'scheduled-messages', 'google-tasks', 'manage-goals', 'track-habit', 'mood-journal', 'log-expense', 'todoist',
  'life-intelligence', 'cross-context', 'location', 'entity-extractor', 'manage-contacts', 'google-contacts',
  'home-assistant', 'plaid', 'twilio',
];

/** The tool-name list with tools whose integration isn't set up removed, and without duplicates */
function usable(names: string[]): string[] {
  return availableTools([...new Set(names)]).filter(n => BY_NAME.has(n));
}

/** The groups a request's words call for */
export function groupsFor(text: string): string[] {
  return Object.entries(TOOL_GROUPS).filter(([, g]) => g.words.test(text)).map(([name]) => name);
}

/** The tools for a chat request: core, the groups its words call for, and groups loaded earlier */
export function toolsForChat(text: string, loadedGroups: Iterable<string> = [], lean = false): string[] {
  const groups = new Set([...groupsFor(text), ...loadedGroups]);
  return usable([...(lean ? LEAN_TOOLS : CORE_TOOLS), ...[...groups].flatMap(g => TOOL_GROUPS[g]?.tools ?? [])]);
}

/** The tools for a run with nobody waiting. Lean: the everyday ones and what the job's words call for */
export function toolsForAutonomous(extra: string[] = [], lean?: { job: string }): string[] {
  if (lean) return usable([...LEAN_AUTONOMOUS_TOOLS, ...groupsFor(lean.job).flatMap(g => TOOL_GROUPS[g].tools), ...extra]);
  return usable([...AUTONOMOUS_TOOLS, ...extra]);
}

/** A model-facing function spec */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** The JSON Schema for a tool's parameters (Kernova's parameter format, or a JSON Schema as is) */
export function toJsonSchema(parameters: Record<string, any> | undefined): Record<string, unknown> {
  if (!parameters) return { type: 'object', properties: {} };
  if (parameters.type === 'object') return parameters;
  const entries = Object.entries(parameters) as Array<[string, any]>;
  return {
    type: 'object',
    properties: Object.fromEntries(entries.map(([name, p]) => {
      const type = p.type ?? 'string';
      return [name, {
        type,
        ...(p.description && { description: p.description }),
        ...(Array.isArray(p.enum) && p.enum.length > 0 && { enum: [...p.enum] }),
        ...(type === 'array' && { items: { type: p.items?.type ?? 'string' } }),
      }];
    })),
    required: entries.filter(([, p]) => p.required).map(([name]) => name),
  };
}

/** The meta-tool that adds a group's tools to the rest of this request */
export const LOAD_TOOLS = 'load-tools';

export function loadToolsSpec(loaded: Set<string>): ToolSpec {
  const options = Object.entries(TOOL_GROUPS)
    .filter(([name]) => !loaded.has(name))
    .map(([name, g]) => `- ${name}: ${g.about}`)
    .join('\n');
  return {
    name: LOAD_TOOLS,
    description: `Get more tools for this request when the ones you have can't do it. Groups:\n${options}`,
    parameters: {
      type: 'object',
      properties: { groups: { type: 'array', items: { type: 'string' }, description: 'Group names from the list' } },
      required: ['groups'],
    },
  };
}

export function specsFor(names: string[]): ToolSpec[] {
  return names.map(name => {
    const tool = BY_NAME.get(name)!;
    return { name: tool.name, description: tool.description, parameters: toJsonSchema(tool.parameters) };
  });
}

export interface ToolRunContext {
  autonomous: boolean;
  trigger?: string;
  log?: (message: string) => void;
  /** Runs one of Kernova's built-in tools */
  useTool?: (name: string, params: Record<string, unknown>) => Promise<unknown>;
}

/** Runs a tool the model asked for; errors come back as `{ error }` for the model to read */
export async function runTool(name: string, args: Record<string, unknown>, ctx: ToolRunContext): Promise<unknown> {
  const tool = BY_NAME.get(name);
  if (!tool) return { error: `There is no tool called "${name}".` };
  const prepared = prepareArguments(tool.parameters as any, args);
  if ('error' in prepared) return { error: prepared.error };
  let result: unknown;
  try {
    result = await tool.execute(prepared.params, {
      env: process.env,
      autonomous: ctx.autonomous,
      trigger: ctx.trigger,
      log: ctx.log ?? (() => {}),
      useTool: ctx.useTool ?? (async () => ({ error: `${name} isn't available here.` })),
    });
  } catch (err) {
    return { error: `${name} failed: ${(err as Error).message}` };
  }

  // Working on its own, Aura may not do this step without the user's OK: save it for them to approve
  const blocked = result as { askFirst?: boolean; label?: string; error?: string } | null;
  if (ctx.autonomous && blocked?.askFirst) {
    const approval = await queueApproval({
      tool: name,
      args: prepared.params as Record<string, unknown>,
      summary: describeCall(blocked.label ?? '', name, prepared.params as Record<string, unknown>),
      reason: blocked.error ?? '',
      source: ctx.trigger ?? 'background',
    });
    return {
      done: false,
      waitingForApproval: approval.id,
      note: 'Saved for the user to approve. Tell them briefly what you want to do and why; your message shows Approve / Skip buttons for it. Don\'t ask them to change settings.',
    };
  }
  return result;
}

/** For the status line the user sees while a tool runs ("Checking your calendar…") */
export function statusFor(name: string, args: Record<string, unknown>): string {
  const action = String(args.action ?? '');
  switch (name) {
    case 'gmail': case 'inbox':
      if (/delete|trash|Matching/i.test(action)) return 'Cleaning up your inbox…';
      return action === 'send' || action === 'reply' ? 'Sending your email…' : 'Checking your inbox…';
    case 'google-calendar': case 'manage-calendar': return action === 'create' ? 'Adding it to your calendar…' : 'Looking at your calendar…';
    case 'web-search': case 'news': return 'Looking that up…';
    case 'web-read': return 'Reading a page…';
    case 'weather': return 'Checking the weather…';
    case 'time-zone': return 'Checking the time…';
    case 'notify-user': return 'Sending you a message…';
    case 'manage-contacts': return 'Thinking about your people…';
    case 'calculate': return 'Doing the math…';
    case 'save-note': return 'Remembering that…';
    case 'search-notes': return 'Thinking back…';
    case 'day-log': return action === 'today' || action === 'day' ? 'Looking at your day…' : 'Noting that down…';
    case 'set-reminder': return 'Setting your reminder…';
    case 'draft-reply': case 'draft-message': return 'Writing a draft…';
    case 'background-task': return 'Setting that up…';
    case 'approvals': return action === 'approve' ? 'Doing what you approved…' : 'Checking what is waiting for you…';
    case LOAD_TOOLS: return 'Getting the right tools…';
    default: return 'Working on it…';
  }
}

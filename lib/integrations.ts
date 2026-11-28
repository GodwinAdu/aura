/**
 * Which integrations can actually work: their keys are set to real values, not the
 * "your-…-key" placeholders from .env.example. Agents only get the tools that can work, and the
 * assistant is told which integrations aren't connected, so it says so instead of trying and failing.
 */

// "your-api-key", "xoxb-your-token", "<token>", "xxx", "changeme", "sk-..."
const PLACEHOLDER = /(^|[^a-z])your[-_ ]|^[<[]|placeholder|change[-_]?me|replace[-_]?me|^x{3,}|^\.{3}|\.{3}$|^(todo|tbd|none|null|undefined)$/i;

/** Whether an environment value is set to something real */
export function isRealValue(value: string | undefined): boolean {
  const v = (value ?? '').trim();
  return v.length > 0 && !PLACEHOLDER.test(v);
}

/** Whether every one of these environment variables has a real value */
export function configured(...names: string[]): boolean {
  return names.every(name => isRealValue(process.env[name]));
}

interface Integration {
  label: string;
  /** Environment variables it needs */
  env: string[];
  /** Tools that only work when it's configured */
  tools: string[];
}

/** Integrations that need keys in .env.local (Google is connected in Settings instead) */
export const INTEGRATIONS: Integration[] = [
  { label: 'GitHub', env: ['GITHUB_TOKEN'], tools: ['github'] },
  { label: 'Notion', env: ['NOTION_TOKEN'], tools: ['notion'] },
  { label: 'Slack', env: ['SLACK_TOKEN'], tools: ['slack'] },
  { label: 'WhatsApp', env: ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID'], tools: ['whatsapp'] },
  { label: 'Spotify', env: ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], tools: ['spotify'] },
  { label: 'Linear', env: ['LINEAR_API_KEY'], tools: ['linear'] },
  { label: 'Home Assistant', env: ['HOME_ASSISTANT_URL', 'HOME_ASSISTANT_TOKEN'], tools: ['home-assistant'] },
  { label: 'Twilio (SMS and calls)', env: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'], tools: ['twilio'] },
  { label: 'Todoist', env: ['TODOIST_API_KEY'], tools: ['todoist'] },
  { label: 'YouTube Music', env: ['GOOGLE_API_KEY'], tools: ['youtube-music'] },
  { label: 'Plaid (bank accounts)', env: ['PLAID_CLIENT_ID', 'PLAID_SECRET'], tools: ['plaid'] },
];

/** The integrations whose keys aren't set (or are placeholders) */
export function missingIntegrations(): Integration[] {
  return INTEGRATIONS.filter(i => !configured(...i.env));
}

/** `tools` without the ones whose integration isn't configured */
export function availableTools(tools: string[]): string[] {
  const unavailable = new Set(missingIntegrations().flatMap(i => i.tools));
  return tools.filter(t => !unavailable.has(t));
}

/**
 * A paragraph for the start of an agent's instructions naming the integrations it would use that
 * aren't connected, or '' when they all are. (The start, because with dynamicInstructions only the
 * text before the first ═══ section is always sent.)
 */
export function notConnectedNote(tools: string[]): string {
  const wanted = new Set(tools);
  const missing = missingIntegrations().filter(i => i.tools.some(t => wanted.has(t)));
  if (missing.length === 0) return '';
  return `NOT CONNECTED: ${missing.map(i => i.label).join(', ')}. You don't have these tools right now. If the user asks for one, say it isn't connected yet (its keys go in .env.local), and help another way if you can.\n\n`;
}

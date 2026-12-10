import { defineTool } from '@kernova/framework';
import { DEFAULT_SETTINGS, getSettings, updateSettings, type SettingKey } from '../../lib/settings';
import { isPowerSetting, loosens } from '../../lib/permissions';

/**
 * Settings Management Tool — Aura changes everyday settings through conversation
 * ("set quiet hours 11pm to 7am", "keep responses short").
 *
 * Settings that give Aura more power (Autonomous mode, integration permissions, higher limits)
 * can only be turned ON by the user in Settings: Aura reads email and web pages, and text in
 * them must never be able to grant Aura new powers. Aura can always turn them OFF.
 * Autonomous runs (triggers) can't change settings at all.
 */

const INTEGRATION_KEYS = ['google_connect', 'github_connect', 'notion_connect', 'slack_connect', 'whatsapp_connect'];

export default defineTool({
  name: 'manage-settings',
  description: `Read and update Aura's settings through conversation. The user can say "enable X", "disable Y", "change Z to W" and you update it.

WHAT YOU CAN CHANGE:
- userName, userEmail, language (e.g., "en", "es", "fr")
- voiceFirst (true/false): "voice mode", "read everything to me", "I can't see the screen well": you read every reply and your own messages aloud, written for the ear. voiceSpeed: 0.85 slower, 1 normal, 1.25, 1.5, 2 very fast ("speak faster/slower")
- responseStyle ("casual", "professional", "concise"), maxResponseLength ("short", "medium", "long")
- theme ("dark", "light", "auto")
- timezone (e.g., "Africa/Accra", "America/New_York")
- morningBriefing time (e.g., "07:00"), eveningCheckin time (e.g., "21:00")
- quietModeEnabled (true/false), quietModeStart, quietModeEnd
- dailyBriefingEnabled, weeklyReviewEnabled, emailDigestEnabled, proactiveSuggestions (true/false)
- notifyInApp / notifyEmail / notifyOnAction (true/false)
- model, temperature
- storeConversations / storeMemories (true/false)

TURN OFF ONLY (the user turns these on in Settings):
- autonomousMode, all integration permissions (google_*, github_*, notion_*, slack_*, whatsapp_*),
  and limits (dailyActionLimit, maxDailyActions, monthlyTokenBudget; lowering is fine)

WHAT YOU CANNOT CHANGE (requires user action):
- Connecting integrations (Google, GitHub, Notion, Slack, WhatsApp) — needs OAuth/API keys in Settings → Integrations

When the user asks to turn on a power setting or connect an integration, tell them it's one switch in Settings.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "get" (read current settings), "set" (update a setting), "list" (show all settings)',
      required: true,
    },
    key: {
      type: 'string',
      description: 'Setting key to read or update (e.g., "timezone", "quietModeEnabled")',
      required: false,
    },
    value: {
      type: 'string',
      description: 'New value for the setting (string, number, or boolean as string)',
      required: false,
    },
  },
  execute: async ({ action, key, value }, ctx) => {
    ctx.log(`⚙️ Settings: ${action} ${key || ''} ${value || ''}`);

    switch (action) {
      case 'get': {
        const settings = await getSettings();
        if (key) {
          const val = settings[key as string];
          if (val === undefined) {
            return { error: `Setting "${key}" not found. Use action:"list" to see available settings.` };
          }
          return { key, value: val, message: `${key} is currently set to: ${val}` };
        }
        return { settings, message: 'All current settings retrieved.' };
      }

      case 'set': {
        if (!key) return { error: 'key is required for set action' };
        if (value === undefined || value === null) return { error: 'value is required for set action' };
        const name = String(key);

        if (ctx.autonomous !== false && ctx.trigger) {
          return { blocked: true, error: "Settings can't be changed during automatic runs. Only you can change them." };
        }

        // Connecting integrations needs OAuth or API keys only the user can provide
        if (INTEGRATION_KEYS.includes(name) || name.endsWith('_token') || name.endsWith('_key')) {
          return {
            cannotChange: true,
            key,
            message: `I can't connect integrations directly — that requires OAuth or API keys that only you can provide. Please go to Settings → Integrations to connect ${name.replace('_connect', '').replace('_token', '')}. I'll be ready to use it as soon as you connect!`,
            settingsUrl: '/settings',
          };
        }

        if (!(name in DEFAULT_SETTINGS)) {
          return {
            error: `"${key}" is not a recognized setting. Available: ${Object.keys(DEFAULT_SETTINGS).slice(0, 10).join(', ')}... (use action:"list" to see all)`,
          };
        }

        // Parse value to the setting's type
        const current = await getSettings();
        const defaultValue = DEFAULT_SETTINGS[name as SettingKey];
        let parsedValue: unknown = value;
        if (typeof defaultValue === 'boolean') {
          // `value` is a string parameter, so a boolean arrives as "true" or "false"
          const text = String(value).trim().toLowerCase();
          if (text !== 'true' && text !== 'false') return { error: `${name} must be true or false.` };
          parsedValue = text === 'true';
        } else if (typeof defaultValue === 'number') {
          parsedValue = Number(value);
          if (!Number.isFinite(parsedValue)) return { error: `${name} must be a number.` };
        } else {
          parsedValue = String(value);
        }

        // Power settings: Aura can lower them, only the user can raise them
        if (isPowerSetting(name) && loosens(name, current[name], parsedValue)) {
          return {
            cannotChange: true,
            key,
            message: `For your safety, only you can turn that on: it's one switch in Settings (${formatSettingName(name)}). I can always turn it off for you.`,
            settingsUrl: '/settings',
          };
        }

        await updateSettings({ [name]: parsedValue });
        ctx.log(`✅ Setting updated: ${name} = ${parsedValue}`);
        return {
          updated: true,
          key,
          value: parsedValue,
          message: `✅ Done! ${formatSettingName(name)} is now ${formatValue(parsedValue)}.`,
        };
      }

      case 'list': {
        const settings = await getSettings();
        const summary = {
          behavior: {
            autonomousMode: settings.autonomousMode,
            responseStyle: settings.responseStyle,
            model: settings.model,
          },
          schedule: {
            timezone: settings.timezone,
            morningBriefing: settings.morningBriefing,
            eveningCheckin: settings.eveningCheckin,
            quietModeEnabled: settings.quietModeEnabled,
          },
          notifications: {
            notifyInApp: settings.notifyInApp,
            notifyEmail: settings.notifyEmail,
          },
          privacy: {
            storeConversations: settings.storeConversations,
            storeMemories: settings.storeMemories,
          },
          limits: {
            dailyActionLimit: settings.dailyActionLimit,
          },
        };
        return { summary, message: 'Here are your current settings grouped by category.' };
      }

      default:
        return { error: `Unknown action: "${action}". Available: get, set, list` };
    }
  },
});

// ─── Helpers ─────────────────────────────────────────────

function formatSettingName(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, s => s.toUpperCase())
    .trim();
}

function formatValue(value: unknown): string {
  if (value === true) return 'enabled ✓';
  if (value === false) return 'disabled ✗';
  return String(value);
}

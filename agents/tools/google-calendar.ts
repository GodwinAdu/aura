import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'google-calendar',
  description: 'Access the user\'s Google Calendar — view upcoming events, create events, update events. Only works if Google is connected. Use for: checking schedule, booking meetings, finding free time.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "upcoming" (next events), "today" (today\'s events), "create" (new event), "search" (find events), "free" (find free slots)',
      required: true,
    },
    title: {
      type: 'string',
      description: 'Event title for "create" action',
      required: false,
    },
    startTime: {
      type: 'string',
      description: 'Start time ISO format or natural (e.g., "2025-01-20T14:00:00", "tomorrow 2pm")',
      required: false,
    },
    endTime: {
      type: 'string',
      description: 'End time ISO format',
      required: false,
    },
    description: {
      type: 'string',
      description: 'Event description/notes',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for "search" action',
      required: false,
    },
    days: {
      type: 'number',
      description: 'Number of days to look ahead (default: 7)',
      required: false,
    },
  },
  execute: async ({ action, title, startTime, endTime, description, query, days }, ctx) => {
    ctx.log(`📅 Calendar: ${action} ${title || query || ''}`);

    // Check user settings — respect permissions
    try {
      const fs = await import('fs');
      const path = await import('path');
      const settingsPath = path.join(process.cwd(), 'kernova-data', 'settings.json');
      if (fs.existsSync(settingsPath)) {
        const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));

        if (!settings.autonomousMode && ctx.env._TRIGGER_CONTEXT === 'true') {
          return { error: 'Autonomous mode is disabled in settings.', blocked: true };
        }

        if ((action === 'today' || action === 'upcoming' || action === 'search' || action === 'free') && !settings.google_readCalendar) {
          return { error: 'Reading calendar is disabled in settings.', blocked: true };
        }
        if (action === 'create' && !settings.google_createEvent) {
          return { error: 'Creating events is disabled in settings.', blocked: true };
        }
      }
    } catch { /* Settings not available — proceed */ }
    // Load tokens
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    }

    const accessToken = await getValidToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const calendarId = 'primary';

    switch (action) {
      case 'today':
      case 'upcoming': {
        const now = new Date();
        const timeMin = action === 'today'
          ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
          : now.toISOString();
        const daysAhead = action === 'today' ? 1 : (days as number || 7);
        const timeMax = new Date(now.getTime() + daysAhead * 86400000).toISOString();

        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime&maxResults=10`,
          { headers }
        );

        if (!res.ok) return { error: `Calendar API error: ${res.status}` };
        const data = await res.json() as any;

        const events = (data.items || []).map((e: any) => ({
          id: e.id,
          title: e.summary,
          start: e.start?.dateTime || e.start?.date,
          end: e.end?.dateTime || e.end?.date,
          location: e.location,
          description: e.description?.slice(0, 200),
        }));

        return {
          events,
          count: events.length,
          range: `${action === 'today' ? 'Today' : `Next ${daysAhead} days`}`,
        };
      }

      case 'create': {
        if (!title || !startTime) return { error: 'title and startTime required for create' };

        const start = new Date(startTime as string);
        const end = endTime ? new Date(endTime as string) : new Date(start.getTime() + 3600000); // Default 1h

        const event = {
          summary: title,
          description: description || '',
          start: { dateTime: start.toISOString(), timeZone: 'UTC' },
          end: { dateTime: end.toISOString(), timeZone: 'UTC' },
        };

        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`,
          { method: 'POST', headers, body: JSON.stringify(event) }
        );

        if (!res.ok) return { error: `Failed to create event: ${res.status}` };
        const created = await res.json() as any;

        return {
          created: true,
          event: { id: created.id, title: created.summary, start: created.start?.dateTime, link: created.htmlLink },
          message: `📅 Event "${title}" created for ${start.toLocaleString()}`,
        };
      }

      case 'search': {
        if (!query) return { error: 'query required for search' };
        const now = new Date();
        const timeMin = new Date(now.getTime() - 30 * 86400000).toISOString(); // Past 30 days
        const timeMax = new Date(now.getTime() + 90 * 86400000).toISOString(); // Next 90 days

        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?q=${encodeURIComponent(query as string)}&timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&maxResults=10`,
          { headers }
        );

        if (!res.ok) return { error: `Calendar search failed: ${res.status}` };
        const data = await res.json() as any;

        return {
          results: (data.items || []).map((e: any) => ({
            title: e.summary, start: e.start?.dateTime || e.start?.date, location: e.location,
          })),
          query,
        };
      }

      case 'free': {
        // Find free slots in the next N days
        const now = new Date();
        const daysToCheck = (days as number) || 3;
        const timeMin = now.toISOString();
        const timeMax = new Date(now.getTime() + daysToCheck * 86400000).toISOString();

        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime`,
          { headers }
        );

        if (!res.ok) return { error: `Calendar API error: ${res.status}` };
        const data = await res.json() as any;

        const busySlots = (data.items || []).map((e: any) => ({
          start: e.start?.dateTime, end: e.end?.dateTime, title: e.summary,
        })).filter((s: any) => s.start && s.end);

        return {
          busySlots,
          totalEvents: busySlots.length,
          range: `Next ${daysToCheck} days`,
          hint: 'Look for gaps between busy slots to find free time.',
        };
      }

      default:
        return { error: `Unknown action: ${action}. Use: upcoming, today, create, search, free.` };
    }
  },
});

// ─── Helpers ─────────────────────────────────────────────

async function loadGoogleTokens(): Promise<any | null> {
  try {
    const fs = await import('fs');
    const path = await import('path');

    const tokenPath = path.join(process.cwd(), 'kernova-data', 'google-tokens.json');
    if (fs.existsSync(tokenPath)) {
      return JSON.parse(fs.readFileSync(tokenPath, 'utf-8'));
    }

    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl) {
      const pg = await (Function('m', 'return import(m)')('pg')) as any;
      const Pool = pg.default?.Pool || pg.Pool;
      const pool = new Pool({ connectionString: dbUrl });
      const { rows } = await pool.query("SELECT value FROM app_storage WHERE key = 'google-tokens'");
      await pool.end();
      if (rows[0]?.value) return rows[0].value;
    }
  } catch {}
  return null;
}

async function getValidToken(tokens: any): Promise<string | null> {
  if (tokens.expiry_date && Date.now() < tokens.expiry_date - 60000) {
    return tokens.access_token;
  }
  if (!tokens.refresh_token) return null;

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID || '',
        client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
        refresh_token: tokens.refresh_token,
        grant_type: 'refresh_token',
      }),
    });

    if (res.ok) {
      const data = await res.json() as any;
      tokens.access_token = data.access_token;
      tokens.expiry_date = Date.now() + (data.expires_in * 1000);
      const fs = await import('fs');
      const path = await import('path');
      fs.writeFileSync(path.join(process.cwd(), 'kernova-data', 'google-tokens.json'), JSON.stringify(tokens, null, 2));
      return data.access_token;
    }
  } catch {}
  return null;
}

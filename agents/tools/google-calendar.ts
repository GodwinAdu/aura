import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'google-calendar',
  description: `Full Google Calendar management — view, create, update, delete events, find free time, list calendars. Only works if Google is connected.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "upcoming", "today", "create", "update", "delete", "search", "free", "get", "move", "listCalendars"',
      required: true,
    },
    eventId: {
      type: 'string',
      description: 'Event ID — required for get, update, delete, move actions',
      required: false,
    },
    title: {
      type: 'string',
      description: 'Event title (for create/update)',
      required: false,
    },
    startTime: {
      type: 'string',
      description: 'Start time ISO format (e.g., "2025-07-15T14:00:00")',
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
    location: {
      type: 'string',
      description: 'Event location',
      required: false,
    },
    attendees: {
      type: 'string',
      description: 'Comma-separated email addresses of attendees',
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
    calendarId: {
      type: 'string',
      description: 'Calendar ID (default: "primary")',
      required: false,
    },
    recurrence: {
      type: 'string',
      description: 'Recurrence rule (e.g., "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR" or "daily", "weekly", "monthly")',
      required: false,
    },
    reminder: {
      type: 'number',
      description: 'Reminder in minutes before event (e.g., 10, 30, 60)',
      required: false,
    },
    color: {
      type: 'string',
      description: 'Event color ID (1-11): 1=lavender, 2=sage, 3=grape, 4=flamingo, 5=banana, 6=tangerine, 7=peacock, 8=graphite, 9=blueberry, 10=basil, 11=tomato',
      required: false,
    },
  },
  execute: async ({ action, eventId, title, startTime, endTime, description, location, attendees, query, days, calendarId: calId, recurrence, reminder, color }, ctx) => {
    ctx.log(`📅 Calendar: ${action} ${title || query || eventId || ''}`);

    const calendarId = (calId as string) || 'primary';

    // ─── Permission Check ─────────────────────────────────────────────
    try {
      const settingsRes = await fetch('http://localhost:3000/api/settings', { signal: AbortSignal.timeout(2000) });
      if (settingsRes.ok) {
        const settings = await settingsRes.json() as any;
        if (!settings.autonomousMode) {
          return { error: 'Autonomous mode is disabled. Enable it in Settings.', blocked: true };
        }
        const readActions = ['today', 'upcoming', 'search', 'free', 'get', 'listCalendars'];
        const createActions = ['create'];
        const modifyActions = ['update', 'move'];
        const deleteActions = ['delete'];

        if (readActions.includes(action as string) && settings.google_readCalendar === false) {
          return { error: 'Reading calendar is disabled in settings.', blocked: true };
        }
        if (createActions.includes(action as string) && settings.google_createEvent === false) {
          return { error: 'Creating events is disabled in settings.', blocked: true };
        }
        if (modifyActions.includes(action as string) && settings.google_createEvent === false) {
          return { error: 'Modifying events is disabled in settings.', blocked: true };
        }
        if (deleteActions.includes(action as string) && settings.google_deleteEvent === false) {
          return { error: 'Deleting events is disabled in settings. Enable "Delete events" in Settings → Integrations.', blocked: true };
        }
      }
    } catch { /* Settings unavailable — allow by default */ }

    // ─── Load Tokens ──────────────────────────────────────────────────
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    }

    const accessToken = await getValidToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const baseUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`;

    // ─── Actions ──────────────────────────────────────────────────────

    switch (action) {
      // ═══ READ ACTIONS ═══════════════════════════════════════════════

      case 'today':
      case 'upcoming': {
        const now = new Date();
        const timeMin = action === 'today'
          ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
          : now.toISOString();
        const daysAhead = action === 'today' ? 1 : ((days as number) || 7);
        const timeMax = new Date(now.getTime() + daysAhead * 86400000).toISOString();

        const res = await fetch(
          `${baseUrl}/events?timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime&maxResults=20`,
          { headers }
        );
        if (!res.ok) return { error: `Calendar API error: ${res.status}` };
        const data = await res.json() as any;

        const events = (data.items || []).map((e: any) => ({
          id: e.id,
          title: e.summary || '(No title)',
          start: e.start?.dateTime || e.start?.date,
          end: e.end?.dateTime || e.end?.date,
          location: e.location,
          description: e.description?.slice(0, 200),
          attendees: e.attendees?.map((a: any) => a.email) || [],
          status: e.status,
          isAllDay: !e.start?.dateTime,
        }));

        return { events, count: events.length, range: action === 'today' ? 'Today' : `Next ${daysAhead} days` };
      }

      case 'get': {
        if (!eventId) return { error: 'eventId required for get action' };
        const res = await fetch(`${baseUrl}/events/${eventId}`, { headers });
        if (!res.ok) return { error: `Failed to get event: ${res.status}` };
        const e = await res.json() as any;
        return {
          id: e.id, title: e.summary, start: e.start?.dateTime || e.start?.date,
          end: e.end?.dateTime || e.end?.date, location: e.location,
          description: e.description, attendees: e.attendees?.map((a: any) => ({ email: a.email, status: a.responseStatus })),
          recurrence: e.recurrence, status: e.status, link: e.htmlLink, creator: e.creator?.email,
        };
      }

      case 'search': {
        if (!query) return { error: 'query required for search action' };
        const now = new Date();
        const timeMin = new Date(now.getTime() - 30 * 86400000).toISOString();
        const timeMax = new Date(now.getTime() + 90 * 86400000).toISOString();

        const res = await fetch(
          `${baseUrl}/events?q=${encodeURIComponent(query as string)}&timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&maxResults=15`,
          { headers }
        );
        if (!res.ok) return { error: `Calendar search failed: ${res.status}` };
        const data = await res.json() as any;

        return {
          results: (data.items || []).map((e: any) => ({
            id: e.id, title: e.summary, start: e.start?.dateTime || e.start?.date,
            end: e.end?.dateTime || e.end?.date, location: e.location,
          })),
          query, count: data.items?.length || 0,
        };
      }

      case 'free': {
        const now = new Date();
        const daysToCheck = (days as number) || 3;
        const timeMin = now.toISOString();
        const timeMax = new Date(now.getTime() + daysToCheck * 86400000).toISOString();

        const res = await fetch(
          `${baseUrl}/events?timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime`,
          { headers }
        );
        if (!res.ok) return { error: `Calendar API error: ${res.status}` };
        const data = await res.json() as any;

        const busySlots = (data.items || [])
          .filter((e: any) => e.start?.dateTime && e.end?.dateTime)
          .map((e: any) => ({ start: e.start.dateTime, end: e.end.dateTime, title: e.summary }));

        // Calculate free slots (work hours 9-17)
        const freeSlots: Array<{ start: string; end: string; duration: string }> = [];
        const workStart = 9;
        const workEnd = 17;

        for (let d = 0; d < daysToCheck; d++) {
          const dayStart = new Date(now.getTime() + d * 86400000);
          dayStart.setHours(workStart, 0, 0, 0);
          const dayEnd = new Date(dayStart);
          dayEnd.setHours(workEnd, 0, 0, 0);

          if (dayStart < now) dayStart.setTime(now.getTime());
          if (dayStart.getDay() === 0 || dayStart.getDay() === 6) continue; // Skip weekends

          const dayBusy = busySlots.filter((s: any) => {
            const sStart = new Date(s.start);
            return sStart >= dayStart && sStart < dayEnd;
          });

          if (dayBusy.length === 0 && dayStart > now) {
            freeSlots.push({ start: dayStart.toISOString(), end: dayEnd.toISOString(), duration: `${workEnd - workStart}h` });
          }
        }

        return { busySlots, freeSlots: freeSlots.slice(0, 5), totalBusy: busySlots.length, range: `Next ${daysToCheck} days` };
      }

      case 'listCalendars': {
        const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', { headers });
        if (!res.ok) return { error: `Failed to list calendars: ${res.status}` };
        const data = await res.json() as any;
        return {
          calendars: (data.items || []).map((c: any) => ({
            id: c.id, name: c.summary, primary: c.primary || false,
            color: c.backgroundColor, accessRole: c.accessRole,
          })),
        };
      }

      // ═══ CREATE / MODIFY / DELETE ═══════════════════════════════════

      case 'create': {
        if (!title || !startTime) return { error: 'title and startTime required for create action' };

        const start = new Date(startTime as string);
        const end = endTime ? new Date(endTime as string) : new Date(start.getTime() + 3600000);

        const event: any = {
          summary: title,
          start: { dateTime: start.toISOString(), timeZone: 'UTC' },
          end: { dateTime: end.toISOString(), timeZone: 'UTC' },
        };

        if (description) event.description = description;
        if (location) event.location = location;
        if (color) event.colorId = color;

        if (attendees) {
          event.attendees = (attendees as string).split(',').map(email => ({ email: email.trim() }));
        }

        if (recurrence) {
          // Support shorthand: "daily", "weekly", "monthly"
          const shortcuts: Record<string, string> = {
            daily: 'RRULE:FREQ=DAILY',
            weekly: 'RRULE:FREQ=WEEKLY',
            monthly: 'RRULE:FREQ=MONTHLY',
            yearly: 'RRULE:FREQ=YEARLY',
          };
          event.recurrence = [(shortcuts[(recurrence as string).toLowerCase()] || recurrence)];
        }

        if (reminder) {
          event.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: reminder }] };
        }

        const res = await fetch(`${baseUrl}/events`, { method: 'POST', headers, body: JSON.stringify(event) });
        if (!res.ok) {
          const err = await res.text().catch(() => '');
          return { error: `Failed to create event: ${res.status} ${err}` };
        }
        const created = await res.json() as any;
        ctx.log(`✅ Created event: ${title}`);
        return { created: true, id: created.id, title: created.summary, start: created.start?.dateTime, link: created.htmlLink, message: `📅 Event "${title}" created for ${start.toLocaleString()}` };
      }

      case 'update': {
        if (!eventId) return { error: 'eventId required for update action' };

        // First get the existing event
        const getRes = await fetch(`${baseUrl}/events/${eventId}`, { headers });
        if (!getRes.ok) return { error: `Event not found: ${getRes.status}` };
        const existing = await getRes.json() as any;

        // Apply updates
        if (title) existing.summary = title;
        if (description) existing.description = description;
        if (location) existing.location = location;
        if (color) existing.colorId = color;
        if (startTime) existing.start = { dateTime: new Date(startTime as string).toISOString(), timeZone: 'UTC' };
        if (endTime) existing.end = { dateTime: new Date(endTime as string).toISOString(), timeZone: 'UTC' };
        if (attendees) {
          existing.attendees = (attendees as string).split(',').map(email => ({ email: email.trim() }));
        }
        if (reminder) {
          existing.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: reminder }] };
        }

        const res = await fetch(`${baseUrl}/events/${eventId}`, {
          method: 'PUT', headers, body: JSON.stringify(existing),
        });
        if (!res.ok) return { error: `Failed to update event: ${res.status}` };
        const updated = await res.json() as any;
        ctx.log(`✅ Updated event: ${updated.summary}`);
        return { updated: true, id: updated.id, title: updated.summary, start: updated.start?.dateTime, message: `✅ Event "${updated.summary}" updated.` };
      }

      case 'delete': {
        if (!eventId) return { error: 'eventId required for delete action' };

        const res = await fetch(`${baseUrl}/events/${eventId}`, { method: 'DELETE', headers });
        if (!res.ok) return { error: `Failed to delete event: ${res.status}` };
        ctx.log(`🗑️ Deleted event: ${eventId}`);
        return { deleted: true, eventId, message: '✅ Event deleted.' };
      }

      case 'move': {
        if (!eventId) return { error: 'eventId required for move action' };
        const destCalendar = (calId as string) || 'primary';
        // Move to a different calendar
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}/move?destination=${encodeURIComponent(destCalendar)}`,
          { method: 'POST', headers }
        );
        if (!res.ok) return { error: `Failed to move event: ${res.status}` };
        const moved = await res.json() as any;
        return { moved: true, id: moved.id, calendar: destCalendar, message: `✅ Event moved to calendar "${destCalendar}".` };
      }

      default:
        return { error: `Unknown action: "${action}". Available: upcoming, today, create, update, delete, search, free, get, move, listCalendars` };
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
      const { createRequire } = await import('module');
      const require = createRequire(process.cwd() + '/package.json');
      const pg = require('pg');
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

      // Persist refreshed tokens
      try {
        const fs = await import('fs');
        const path = await import('path');
        fs.writeFileSync(path.join(process.cwd(), 'kernova-data', 'google-tokens.json'), JSON.stringify(tokens, null, 2));
      } catch {}

      try {
        const dbUrl = process.env.DATABASE_URL;
        if (dbUrl) {
          const { createRequire } = await import('module');
          const require = createRequire(process.cwd() + '/package.json');
          const pg = require('pg');
          const Pool = pg.default?.Pool || pg.Pool;
          const pool = new Pool({ connectionString: dbUrl });
          await pool.query(
            `INSERT INTO app_storage (key, value, updated_at) VALUES ('google-tokens', $1, NOW()) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
            [JSON.stringify(tokens)]
          );
          await pool.end();
        }
      } catch {}

      return data.access_token;
    }
  } catch {}
  return null;
}

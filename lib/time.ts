/**
 * Times in the user's time zone (Settings → timezone), for tools that take times from the model or
 * the user. A time without an offset ("2026-11-06T14:00") is the user's local time, never the
 * server's: once Aura runs on a server, those differ.
 */

import { localParts } from './settings';
import { parseWhen, zonedTime } from './reminders';

/**
 * An instant from an exact ISO time (with Z or an offset), a local ISO date or time
 * ("2026-11-06", "2026-11-06T14:00"), or words ("tomorrow 2pm", "friday 15:00"). Null if unclear.
 */
export function toInstant(value: string, timeZone: string, now = new Date()): Date | null {
  const v = String(value ?? '').trim();
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}T.+([zZ]|[+-]\d{2}:?\d{2})$/.test(v)) {
    const exact = new Date(v);
    return Number.isNaN(exact.getTime()) ? null : exact;
  }
  const local = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/.exec(v);
  if (local) return zonedTime(timeZone, +local[1], +local[2], +local[3], local[4] ? +local[4] : 0, local[5] ? +local[5] : 0);
  return parseWhen(v, timeZone, now);
}

/** Midnight at the start of the user's local day, `offsetDays` from today */
export function localDayStart(timeZone: string, now = new Date(), offsetDays = 0): Date {
  const [y, mo, d] = localParts(timeZone, now).date.split('-').map(Number);
  const day = new Date(Date.UTC(y, mo - 1, d + offsetDays));
  return zonedTime(timeZone, day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 0, 0);
}

/** The user's local date ("YYYY-MM-DD") `offsetDays` from today */
export function localDate(timeZone: string, now = new Date(), offsetDays = 0): string {
  return localParts(timeZone, new Date(localDayStart(timeZone, now, offsetDays).getTime() + 12 * 3_600_000)).date;
}

/** A date the user named ("today", "yesterday", "2026-11-04", "monday") as a local date, or null */
export function namedDate(value: string | undefined, timeZone: string, now = new Date()): string | null {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v || v === 'today') return localDate(timeZone, now);
  if (v === 'yesterday') return localDate(timeZone, now, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const instant = toInstant(v, timeZone, now);
  return instant ? localParts(timeZone, instant).date : null;
}

/**
 * Reminders: saved with an exact time, understood in the user's time zone, and delivered in code
 * when due (a chat message from Aura plus a phone notification, no model run), so a reminder can't
 * be lost to a model that forgets to send it. The `reminders` trigger checks every minute.
 */

import { storageGet, storageSet } from "./storage";
import { getSettings, localParts } from "./settings";
import { addNotification, addPushNotification } from "./notifications";
import { sendPush } from "./push";

/** How a reminder repeats */
export type Repeat = "daily" | "weekdays" | "weekly" | "monthly" | "quarterly" | "yearly";
export const REPEATS: Repeat[] = ["daily", "weekdays", "weekly", "monthly", "quarterly", "yearly"];

export interface Reminder {
  id: string;
  message: string;
  /** When it's due next (ISO, UTC) */
  dueAt: string;
  createdAt: string;
  priority: "low" | "medium" | "high";
  /** Repeating reminders stay pending, moving to their next time each time they're sent */
  status: "pending" | "sent" | "cancelled" | "paused";
  sentAt?: string;
  repeat?: Repeat;
  /** For repeating ones: when it was last sent */
  lastSentAt?: string;
  /** Set by life-automation ("Pay rent", "Car oil change") */
  name?: string;
}

const KEY = "reminders";

// ─── Times in the user's time zone ──────────────────────────────────────────────

function validZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** The wall-clock year, month, day, hour, minute of `date` in a time zone */
function wallClock(timeZone: string, date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    y: +parts.year,
    mo: +parts.month,
    d: +parts.day,
    h: +parts.hour,
    mi: +parts.minute,
  };
}

/** The moment a wall-clock time happens in a time zone */
export function zonedTime(
  timeZone: string,
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
): Date {
  const zone = validZone(timeZone);
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  const offsetAt = (t: number) => {
    const w = wallClock(zone, new Date(t));
    return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi) - t;
  };
  let t = wanted - offsetAt(wanted);
  t = wanted - offsetAt(t); // again, in case a daylight-saving change falls in between
  return new Date(t);
}

const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const DAY = String.raw`(today|tonight|tomorrow|tmrw|(?:next |on |this )?(?:sun|mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur)(?:day)?)`;
const TIME = String.raw`(noon|midday|midnight|\d{1,2}(?::\d{2})?(?: ?(?:am|pm|a\.m\.|p\.m\.))?)`;

/** Hours and minutes from "9", "9:30", "9am", "21:00", "noon" (null when it isn't a time) */
function parseClock(
  text: string,
  evening: boolean,
): { h: number; mi: number } | null {
  if (text === "noon" || text === "midday") return { h: 12, mi: 0 };
  if (text === "midnight") return { h: 0, mi: 0 };
  const m = /^(\d{1,2})(?::(\d{2}))? ?(am|pm|a\.m\.|p\.m\.)?$/.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const mi = Number(m[2] ?? 0);
  const half = m[3]?.replace(/\./g, "");
  if (mi > 59) return null;
  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half === "pm" ? 12 : 0);
  } else if (h > 23) {
    return null;
  } else if (evening && h < 12) {
    h += 12; // "tonight at 9"
  }
  return { h, mi };
}

/** Days from today (local) to the day named in `day` */
function daysAhead(
  day: string,
  weekday: number,
  timePassedToday: boolean,
): number {
  if (day === "today" || day === "tonight") return 0;
  if (day === "tomorrow" || day === "tmrw") return 1;
  const name = day.replace(/^(next|on|this) /, "");
  const target = DAY_NAMES.findIndex((d) => d.startsWith(name.slice(0, 3)));
  if (target < 0) return -1;
  const ahead = (target - weekday + 7) % 7;
  return ahead === 0 && (day.startsWith("next ") || timePassedToday)
    ? 7
    : ahead;
}

/**
 * When a reminder is due, from what the user said: "tomorrow 9am", "in 2 hours", "friday 3pm",
 * "tonight", "9:30", or an exact time ("2026-11-06T09:00" is local time; with Z or an offset it's
 * exact). Null when it can't tell.
 */
export function parseWhen(
  input: string,
  timeZone: string,
  now = new Date(),
): Date | null {
  const zone = validZone(timeZone);
  const text = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^(at|on|by) /, "");
  if (!text) return null;

  if (
    /^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}(:\d{2}(\.\d+)?)?(z|[+-]\d{2}:?\d{2})$/.test(
      text,
    )
  ) {
    const exact = new Date(input.trim());
    return Number.isNaN(exact.getTime()) ? null : exact;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})[t ](\d{1,2}):(\d{2})(?::\d{2})?$/.exec(
    text,
  );
  if (iso) return zonedTime(zone, +iso[1], +iso[2], +iso[3], +iso[4], +iso[5]);

  const relative =
    /^in (an?|half an|\d+(?:\.\d+)?) ?(minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w)$/.exec(
      text,
    );
  if (relative) {
    const amount =
      relative[1] === "half an"
        ? 0.5
        : /^an?$/.test(relative[1])
          ? 1
          : Number(relative[1]);
    const unit = relative[2][0];
    const minutes =
      unit === "m" ? 1 : unit === "h" ? 60 : unit === "d" ? 1440 : 10080;
    return new Date(now.getTime() + Math.round(amount * minutes) * 60_000);
  }

  let day: string | undefined;
  let clock: string | undefined;
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`^${DAY}(?: at| @)? ${TIME}$`).exec(text)))
    [day, clock] = [m[1], m[2]];
  else if ((m = new RegExp(`^${TIME}(?: on)? ${DAY}$`).exec(text)))
    [clock, day] = [m[1], m[2]];
  else if ((m = new RegExp(`^${TIME}$`).exec(text))) clock = m[1];
  else if ((m = new RegExp(`^${DAY}$`).exec(text))) day = m[1];
  else return null;

  const local = localParts(zone, now);
  const [y, mo, d] = local.date.split("-").map(Number);
  const nowMinutes =
    Number(local.time.slice(0, 2)) * 60 + Number(local.time.slice(3, 5));

  let time: { h: number; mi: number } | null;
  if (clock) {
    time = parseClock(clock, day === "tonight");
  } else if (day === "tonight") {
    time = { h: 20, mi: 0 };
  } else if (day === "today") {
    return null; // "today" alone doesn't say when
  } else {
    time = { h: 9, mi: 0 }; // "tomorrow", "friday": in the morning
  }
  if (!time) return null;
  const passedToday = time.h * 60 + time.mi <= nowMinutes;

  // Only a time: today if it's still ahead, else tomorrow
  const ahead = day
    ? daysAhead(day, local.weekday, passedToday)
    : passedToday
      ? 1
      : 0;
  if (ahead < 0) return null;
  const target = new Date(Date.UTC(y, mo - 1, d + ahead));
  return zonedTime(
    zone,
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    time.h,
    time.mi,
  );
}

/** A repeat from the user's or the model's words ("every 3 months" → quarterly), or null */
export function parseRepeat(value: string | undefined): Repeat | null {
  const v = String(value ?? "").trim().toLowerCase().replace(/^every\s+/, "");
  if (!v || v === "none" || v === "once") return null;
  if (/^(day|daily)$/.test(v)) return "daily";
  if (/^(weekday|weekdays|work ?day|work ?days|business days?)$/.test(v)) return "weekdays";
  if (/^(week|weekly)$/.test(v)) return "weekly";
  if (/^(month|monthly)$/.test(v)) return "monthly";
  if (/^(3 months|three months|quarter|quarterly)$/.test(v)) return "quarterly";
  if (/^(year|yearly|annually|annual)$/.test(v)) return "yearly";
  return null;
}

/**
 * The next time a repeating reminder is due after `after`: same local time, the next day, weekday,
 * week, month (the last day when a month is shorter), quarter, or year
 */
export function nextOccurrence(from: Date, repeat: Repeat, timeZone: string, after: Date): Date {
  const zone = validZone(timeZone);
  const start = wallClock(zone, from);
  const months = repeat === "monthly" ? 1 : repeat === "quarterly" ? 3 : repeat === "yearly" ? 12 : 0;
  for (let n = 1; n < 10_000; n++) {
    let y: number;
    let mo: number;
    let d: number;
    if (months) {
      const total = start.mo - 1 + n * months;
      y = start.y + Math.floor(total / 12);
      mo = (total % 12) + 1;
      d = Math.min(start.d, new Date(Date.UTC(y, mo, 0)).getUTCDate());
    } else {
      const day = new Date(Date.UTC(start.y, start.mo - 1, start.d + n * (repeat === "weekly" ? 7 : 1)));
      if (repeat === "weekdays" && [0, 6].includes(day.getUTCDay())) continue;
      [y, mo, d] = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()];
    }
    const next = zonedTime(zone, y, mo, d, start.h, start.mi);
    if (next.getTime() > after.getTime()) return next;
  }
  throw new Error("No next occurrence found");
}

/** "today at 17:30", "tomorrow at 09:00", "Friday at 15:00", "Mon 17 Nov at 09:00" */
export function formatWhen(
  date: Date,
  timeZone: string,
  now = new Date(),
): string {
  const zone = validZone(timeZone);
  const at = localParts(zone, date);
  if (at.date === localParts(zone, now).date) return `today at ${at.time}`;
  if (at.date === localParts(zone, new Date(now.getTime() + 86_400_000)).date)
    return `tomorrow at ${at.time}`;
  if (date.getTime() - now.getTime() < 6 * 86_400_000)
    return `${at.weekdayName} at ${at.time}`;
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
  return `${day} at ${at.time}`;
}

// ─── Saved reminders ─────────────────────────────────────────────────────────────

export async function listReminders(): Promise<Reminder[]> {
  return (await storageGet<Reminder[]>(KEY)) ?? [];
}

export async function addReminder(input: {
  message: string;
  dueAt: Date;
  priority?: string;
  repeat?: Repeat | null;
  name?: string;
}): Promise<Reminder> {
  const reminder: Reminder = {
    id: `rem_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    message: input.message,
    dueAt: input.dueAt.toISOString(),
    createdAt: new Date().toISOString(),
    priority: (["low", "medium", "high"].includes(String(input.priority))
      ? input.priority
      : "medium") as Reminder["priority"],
    status: "pending",
    ...(input.repeat && { repeat: input.repeat }),
    ...(input.name && { name: input.name }),
  };
  const all = await listReminders();
  // Keep pending and paused ones, and the last 100 others
  const active = (r: Reminder) => r.status === "pending" || r.status === "paused";
  const done = all.filter((r) => !active(r)).slice(-100);
  await storageSet(KEY, [...all.filter(active), ...done, reminder]);
  return reminder;
}

export async function cancelReminder(id: string): Promise<Reminder | null> {
  const all = await listReminders();
  const reminder = all.find((r) => r.id === id && (r.status === "pending" || r.status === "paused"));
  if (!reminder) return null;
  reminder.status = "cancelled";
  await storageSet(KEY, all);
  return reminder;
}

/** Pauses or resumes a reminder; a resumed repeating one skips the times it missed while paused */
export async function setReminderPaused(id: string, paused: boolean, now = new Date()): Promise<Reminder | null> {
  const all = await listReminders();
  const reminder = all.find((r) => r.id === id && r.status === (paused ? "pending" : "paused"));
  if (!reminder) return null;
  reminder.status = paused ? "paused" : "pending";
  if (!paused && reminder.repeat && Date.parse(reminder.dueAt) <= now.getTime()) {
    const settings = await getSettings();
    reminder.dueAt = nextOccurrence(new Date(reminder.dueAt), reminder.repeat, String(settings.timezone || "UTC"), now).toISOString();
  }
  await storageSet(KEY, all);
  return reminder;
}

/** Pending reminders, soonest first */
export async function pendingReminders(): Promise<Reminder[]> {
  return (await listReminders())
    .filter((r) => r.status === "pending")
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

/**
 * Sends every reminder that's due: a message in the main chat and a notification on the user's
 * devices, even in quiet hours (they asked for it). Late ones (Aura was off) say when they were
 * due. Returns how many it sent.
 */
export async function deliverDueReminders(now = new Date()): Promise<number> {
  const all = await listReminders();
  const due = all.filter(
    (r) => r.status === "pending" && Date.parse(r.dueAt) <= now.getTime(),
  );
  if (due.length === 0) return 0;

  const settings = await getSettings();
  const zone = String(settings.timezone || "UTC");
  const backendUrl = process.env.KERNOVA_URL || "http://127.0.0.1:4555";

  // Marked before sending, so an overlapping check can't send one twice: one-off reminders as
  // sent, repeating ones moved to their next time (once, even if several were missed)
  const dueTimes = new Map(due.map((r) => [r.id, r.dueAt]));
  for (const r of due) {
    if (r.repeat) {
      r.lastSentAt = now.toISOString();
      r.dueAt = nextOccurrence(new Date(r.dueAt), r.repeat, zone, now).toISOString();
    } else {
      r.status = "sent";
      r.sentAt = now.toISOString();
    }
  }
  await storageSet(KEY, all);

  for (const r of due) {
    const dueAt = dueTimes.get(r.id)!;
    const late = now.getTime() - Date.parse(dueAt) > 10 * 60_000;
    const text = `⏰ Reminder${late ? ` (for ${formatWhen(new Date(dueAt), zone, now)})` : ""}: ${r.message}`;

    let inChat = false;
    try {
      const res = await fetch(`${backendUrl}/threads/main-chat/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "assistant", content: text }),
        signal: AbortSignal.timeout(10_000),
      });
      inChat = res.ok;
    } catch (err) {
      console.error(
        "[reminders] Could not add the reminder to chat:",
        (err as Error).message,
      );
    }

    const priority = r.priority === "high" ? "high" : "medium";
    if (settings.notifyInApp !== false || !inChat) {
      await addNotification({
        title: text.slice(0, 60),
        message: text,
        type: "reminder",
        priority,
        trigger: "reminders",
      });
    }
    await addPushNotification({
      title: "Reminder",
      message: r.message,
      icon: "⏰",
    });
    await sendPush({
      title: "⏰ Reminder",
      body: r.message,
      url: "/chat",
      tag: r.id,
    }).catch((err) => {
      console.error("[reminders] Push failed:", (err as Error).message);
      return 0;
    });
    console.log(`  [reminders] Sent: ${r.message.slice(0, 60)}`);
  }
  return due.length;
}

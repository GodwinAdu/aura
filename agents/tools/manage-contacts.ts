import { defineTool } from '@kernova/framework';
import { getSettings } from '../../lib/settings';
import { matches } from '../../lib/collections';
import { localDate, namedDate } from '../../lib/time';
import { cadenceLabel, contacts, daysBetween, markTalked, overdue, parseCadence, setCadence, type Contact } from '../../lib/people';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A birthday from "March 14", "14 March 1990", "1990-03-14", "03-14", or "14/03" (day first) */
export function parseBirthday(value: string): string | null {
  const v = value.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\bof\b/g, ' ').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
  const valid = (y: number | null, m: number, d: number) =>
    m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y ?? 2024, m, 0)).getUTCDate() ? `${y ? `${y}-` : ''}${pad(m)}-${pad(d)}` : null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) return valid(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})-(\d{1,2})$/.exec(v))) return valid(null, +m[1], +m[2]);
  if ((m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(v))) return valid(m[3] ? +m[3] : null, +m[2], +m[1]);
  const monthOf = (word: string) => MONTHS.indexOf(word.slice(0, 3)) + 1;
  if ((m = /^([a-z]+) (\d{1,2})(?: (\d{4}))?$/.exec(v)) && monthOf(m[1]) > 0) return valid(m[3] ? +m[3] : null, monthOf(m[1]), +m[2]);
  if ((m = /^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/.exec(v)) && monthOf(m[2]) > 0) return valid(m[3] ? +m[3] : null, monthOf(m[2]), +m[1]);
  return null;
}

/** Days from `today` (YYYY-MM-DD) to the next birthday, and the age they turn when the year is known */
export function nextBirthday(birthday: string, today: string): { inDays: number; date: string; turning?: number } {
  const [year, month, day] = birthday.length === 10 ? birthday.split('-').map(Number) : [null, ...birthday.split('-').map(Number)];
  const [ty] = today.split('-').map(Number);
  const on = (y: number) => {
    const d = Math.min(day!, new Date(Date.UTC(y, month!, 0)).getUTCDate()); // Feb 29 → Feb 28
    return `${y}-${pad(month!)}-${pad(d)}`;
  };
  const date = on(ty) >= today ? on(ty) : on(ty + 1);
  const inDays = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  return { inDays, date, ...(year && { turning: Number(date.slice(0, 4)) - year }) };
}

const card = (c: Contact, today: string) => ({
  id: c.id,
  name: c.name,
  ...(c.relationship && { relationship: c.relationship }),
  ...(c.birthday && { birthday: c.birthday, nextBirthday: nextBirthday(c.birthday, today) }),
  notes: c.notes.slice(-10).map(n => `${n.at.slice(0, 10)}: ${n.text}`),
  ...(c.lastTalkedAt && { lastTalked: c.lastTalkedAt, daysSince: daysBetween(c.lastTalkedAt, today) }),
  ...(c.cadenceDays && { keepInTouch: cadenceLabel(c.cadenceDays) }),
});

export default defineTool({
  name: 'manage-contacts',
  description: 'The people in the user\'s life: save or update someone (relationship, birthday, things to remember, how often they want to keep in touch), search, list, get everything known about a person, see upcoming birthdays, record that they talked ("talked"), see who they haven\'t caught up with for longer than they\'d like ("keep-in-touch"), or delete. Use whenever the user mentions someone worth remembering. Time with a saved person noted in the day journal updates "last talked" on its own.',
  parameters: {
    action: { type: 'string', description: 'save, search, list, context, birthdays, talked, keep-in-touch, or delete', required: true, enum: ['save', 'search', 'list', 'context', 'birthdays', 'talked', 'keep-in-touch', 'delete'] },
    name: { type: 'string', description: 'The person\'s name (save, context, delete)', required: false },
    relationship: { type: 'string', description: 'For save: family, friend, colleague, client, mentor, acquaintance, partner (or more specific: "sister", "boss")', required: false },
    info: { type: 'string', description: 'For save: something to remember about them (job, interests, last conversation, what they\'re going through)', required: false },
    birthday: { type: 'string', description: 'For save: their birthday ("March 14", "14 March 1990", "1990-03-14")', required: false },
    query: { type: 'string', description: 'For search: words to look for in names, relationships, and notes', required: false },
    days: { type: 'number', description: 'For birthdays: how many days ahead (default 30)', required: false },
    cadence: { type: 'string', description: 'For save: how often the user wants to be in touch ("weekly", "every 2 weeks", "monthly", "never"); only when they say so', required: false },
    date: { type: 'string', description: 'For talked: when ("today" by default, "yesterday", YYYY-MM-DD)', required: false },
  },
  execute: async ({ action, name, relationship, info, birthday, query, days, cadence, date }, ctx) => {
    const zone = String((await getSettings()).timezone || 'UTC');
    const today = localDate(zone);
    const all = await contacts.all();
    const byName = (who: unknown) => {
      const wanted = String(who ?? '').trim().toLowerCase();
      return wanted ? all.find(c => c.name.toLowerCase() === wanted) ?? all.find(c => matches(c.name, wanted)) : undefined;
    };

    switch (action) {
      case 'save': {
        const who = String(name ?? '').trim();
        if (!who) return { saved: false, error: 'Who? Ask the user for the person\'s name.' };
        let parsedBirthday: string | null = null;
        if (birthday) {
          parsedBirthday = parseBirthday(String(birthday));
          if (!parsedBirthday) return { saved: false, error: `I couldn't read the birthday "${birthday}". Use a form like "March 14" or "1990-03-14".` };
        }
        let cadenceDays: number | null = null;
        if (cadence !== undefined && cadence !== '') {
          cadenceDays = parseCadence(cadence);
          if (cadenceDays === null) return { saved: false, error: `I couldn't read "${cadence}". Use "weekly", "every 2 weeks", "monthly" or "never".` };
        }
        const now = new Date().toISOString();
        const note = info ? [{ text: String(info), at: now }] : [];
        const existing = all.find(c => c.name.toLowerCase() === who.toLowerCase());
        const saved = existing
          ? (await contacts.update(existing.id, {
            ...(relationship ? { relationship: String(relationship) } : {}),
            ...(parsedBirthday && { birthday: parsedBirthday }),
            notes: [...existing.notes, ...note],
            updatedAt: now,
          }))!
          : await contacts.add({
            name: who,
            ...(relationship ? { relationship: String(relationship) } : {}),
            ...(parsedBirthday && { birthday: parsedBirthday }),
            notes: note,
            createdAt: now,
            updatedAt: now,
          });
        const final = cadenceDays !== null ? (await setCadence(saved.id, cadenceDays, today)) ?? saved : saved;
        ctx.log(`👤 ${existing ? 'Updated' : 'Saved'} ${who}`);
        return { saved: true, updated: Boolean(existing), contact: card(final, today) };
      }

      case 'search': {
        const q = String(query ?? name ?? '').trim();
        if (!q) return { error: 'What should I search for?' };
        const found = all.filter(c => matches(`${c.name} ${c.relationship ?? ''} ${c.notes.map(n => n.text).join(' ')}`, q));
        return { results: found.map(c => card(c, today)), count: found.length };
      }

      case 'list':
        return {
          contacts: all.map(c => ({ id: c.id, name: c.name, ...(c.relationship && { relationship: c.relationship }), ...(c.birthday && { birthday: c.birthday }), ...(c.lastTalkedAt && { lastTalked: c.lastTalkedAt }) })),
          count: all.length,
          ...(all.length === 0 && { message: 'No contacts saved yet.' }),
        };

      case 'context': {
        const person = byName(name);
        return person ? { contact: card(person, today) } : { found: false, message: `Nothing saved about ${name ?? 'them'} yet.` };
      }

      case 'birthdays': {
        const ahead = Math.min(366, Math.max(0, Number(days) || 30));
        const upcoming = all
          .filter(c => c.birthday)
          .map(c => ({ name: c.name, relationship: c.relationship, ...nextBirthday(c.birthday!, today) }))
          .filter(b => b.inDays <= ahead)
          .sort((a, b) => a.inDays - b.inDays);
        return { days: ahead, upcoming, ...(upcoming.length === 0 && { message: `No birthdays in the next ${ahead} days.` }) };
      }

      case 'talked': {
        const person = byName(name);
        if (!person) return { saved: false, error: `No one named ${name ?? '(none given)'} is saved. Save them first if they matter to the user.` };
        const when = namedDate(date ? String(date) : undefined, zone) ?? today;
        const updated = await markTalked(person.id, when);
        return { saved: true, contact: card(updated ?? person, today) };
      }

      case 'keep-in-touch': {
        const due = overdue(all, today);
        return {
          overdue: due.map(o => ({
            name: o.name, relationship: o.relationship, wants: cadenceLabel(o.cadenceDays).toLowerCase(),
            lastTalked: o.lastTalkedAt ?? 'not recorded yet', ...(o.daysSince !== null && { daysSince: o.daysSince }),
            notes: all.find(c => c.id === o.id)?.notes.slice(-3).map(n => n.text) ?? [],
          })),
          ...(due.length === 0 && { message: 'Everyone is caught up with.' }),
        };
      }

      case 'delete': {
        const person = byName(name);
        if (!person) return { deleted: false, error: `No contact named ${name ?? '(none given)'}.` };
        await contacts.remove(person.id);
        return { deleted: true, name: person.name };
      }

      default:
        return { error: 'Unknown action. Use save, search, list, context, birthdays, talked, keep-in-touch, or delete.' };
    }
  },
});

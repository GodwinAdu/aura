import { auraTrigger } from '../../lib/aura-trigger';
import { getSettings, localParts } from '../../lib/settings';
import { dayEntries, uncoveredParts } from '../../lib/day-log';
import { storageGet, storageSet } from '../../lib/storage';

/**
 * Check-ins through the day (Settings → Check-ins through the day; default 09:30, 12:00, 14:30,
 * 17:00 and 19:00 in the user's time zone): one warm question so they can tell Aura what's going on,
 * aimed at the part of the day they haven't mentioned yet. What they answer goes in the day journal
 * (day-log), which the evening check-in, the next briefing and the weekly review build on.
 *
 * Respectful by design: skipped in quiet hours and when they've chatted in the last 45 minutes; after
 * one unanswered check-in the next is lighter, and after two unanswered it waits until they reply.
 */

const SENT_KEY = 'day_checkins_sent';

async function lastUserMessageAt(): Promise<number> {
  try {
    const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';
    const res = await fetch(`${backendUrl}/threads/main-chat/messages?limit=30`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return 0;
    const data = await res.json() as { messages?: Array<{ role: string; createdAt?: string }> };
    const last = [...(data.messages ?? [])].reverse().find(m => m.role === 'user');
    return last?.createdAt ? Date.parse(last.createdAt) || 0 : 0;
  } catch {
    return 0;
  }
}

/** How many check-ins went out since the user last wrote (today's only) */
export function unansweredCount(sent: string[], lastUserAt: number, dayStart: number): number {
  return sent.map(t => Date.parse(t)).filter(t => t > lastUserAt && t >= dayStart).length;
}

export async function checkInGoal(): Promise<string | null> {
  const settings = await getSettings();
  const local = localParts(String(settings.timezone || 'UTC'));
  const now = Date.now();

  const sent = (await storageGet<string[]>(SENT_KEY)) ?? [];
  const unanswered = unansweredCount(sent, await lastUserMessageAt(), now - 18 * 3_600_000);
  // Two questions in a row with no answer: they're busy or need space. Wait for them.
  if (unanswered >= 2) return null;
  await storageSet(SENT_KEY, [...sent, new Date(now).toISOString()].slice(-20));

  const today = await dayEntries();
  const gaps = uncoveredParts(today, local.time);
  const hour = Number(local.time.slice(0, 2));
  const moment = hour < 11 ? 'morning' : hour < 15 ? 'midday' : hour < 18 ? 'afternoon' : 'evening';

  const aim = gaps.length > 0
    ? `They haven't told you anything about their ${gaps.join(' or ')} yet: that's what to ask about (the most recent of those first).`
    : 'They\'ve shared something from every part of the day so far: ask about what\'s happening now or what\'s next, or follow up on something they said.';

  return `It's the user's ${moment} (${local.time}). Check in on their day like someone who genuinely cares and loves hearing about it.

${aim}

1. Read THEIR DAY SO FAR and the recent conversation. Look at today's calendar if Google is connected (skip quietly if not) so your question fits their day.
2. Choose ONE question, the most caring and relevant one:
   - Best: follow up on something specific they mentioned or that's on their calendar ("How did the meeting with Kofi go?"). If you follow up on something in THINGS THEY MENTIONED, use day-log action "followups" to mark it asked.
   - Otherwise an easy, open question about the part of the day above ("What have you been up to since lunch?", "Have you had a proper lunch today?", "How's your evening shaping up?").
   - If they seemed stressed or tired earlier, lead with care ("You sounded stretched this morning. How are you holding up?").
3. Send it with notify-user (priority "low"): 1-2 short lines, warm and natural, their name at most once, with exactly ONE question in it (one question mark: pick the best question, never two). Vary your wording; never sound like a form or repeat an earlier check-in. Add a small kind touch only now and then (water, a stretch, a well-earned break).${unanswered === 1 ? `
4. They didn't answer your last check-in, so keep this one extra light and easy to ignore, with no pressure ("No need to reply, just thinking of you. Hope the afternoon's kind to you 💛" is fine, or a tiny question).` : ''}`;
}

export default auraTrigger({
  name: 'day-check-in',
  description: 'Gentle questions about the user\'s day at the check-in times in Settings, aimed at what they haven\'t shared yet',
  gate: { dailyAtEach: 'dayCheckinTimes', quiet: true, unlessChattedWithinMinutes: 45 },
  goal: checkInGoal,
  priority: 'low',
});

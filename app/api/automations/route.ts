import { NextResponse } from 'next/server';
import { storageGet } from '@/lib/storage';
import { getSettings } from '@/lib/settings';
import { loadGoogleTokens } from '@/lib/google';
import { AUTOMATIONS_KEY, stateKey, type GateOptions, type GateState } from '@/lib/trigger-gates';
import { describeAutomation, sortAutomations } from '@/lib/automation-status';
import { formatWhen, pendingReminders } from '@/lib/reminders';

const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

/**
 * GET /api/automations — what Aura does on its own: whether its agent server is running (nothing
 * automatic happens otherwise), and for each trigger its schedule, status, last and next run.
 * The trigger list is saved by the agent server when it starts checking.
 */
export async function GET() {
  const [registry, settings, google, engineRunning, reminders] = await Promise.all([
    storageGet<{ startedAt: string; triggers: GateOptions[] }>(AUTOMATIONS_KEY),
    getSettings(),
    loadGoogleTokens().catch(() => null),
    fetch(`${backendUrl}/health`, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
      .then(res => res.ok)
      .catch(() => false),
    pendingReminders(),
  ]);

  const triggers = registry?.triggers ?? [];
  const states = await Promise.all(triggers.map(t => storageGet<GateState>(stateKey(t.trigger))));
  const now = new Date();
  const zone = String(settings.timezone || 'UTC');
  const soonest = reminders[0];
  const nextReminder = soonest
    ? `${formatWhen(new Date(soonest.dueAt), zone, now)}${reminders.length > 1 ? ` (+${reminders.length - 1} more)` : ''}`
    : undefined;
  const automations = sortAutomations(
    triggers.map((t, i) => describeAutomation(t, settings, states[i] ?? {}, { now, googleConnected: Boolean(google), nextReminder })),
  );

  return NextResponse.json({ engineRunning, checkingSince: registry?.startedAt ?? null, automations });
}

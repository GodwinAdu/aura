/**
 * Runs Aura's agent loop on its own: a trigger (briefing, check-in, email triage) or a background
 * task. Sees the recent main chat (so it continues threads and never repeats itself), what Aura
 * knows about the user and their local time (lib/brain/profile.ts), and runs tools as autonomous,
 * so the stricter "on its own" permissions apply.
 *
 * One run per name at a time: a trigger checked every minute can't start a second copy while the
 * first is still working.
 */

import { runAgent, type RunResult } from './loop';
import { loadHistory } from './history';
import { unannouncedApprovals } from '../approvals';
import { messageUser } from '../chat-post';

const running = new Set<string>();

export function isRunning(name: string): boolean {
  return running.has(name);
}

export async function runAutonomous(options: { name: string; goal: string; extraTools?: string[] }): Promise<RunResult | null> {
  if (running.has(options.name)) return null;
  running.add(options.name);
  const started = Date.now();
  try {
    const history = (await loadHistory('main-chat')).slice(-12);
    const result = await runAgent({
      mode: 'autonomous',
      trigger: options.name,
      input: `[${options.name}] ${options.goal}`,
      history,
      extraTools: options.extraTools,
      signal: AbortSignal.timeout(5 * 60_000),
    });
    const used = result.tools.map(t => t.name).join(', ') || 'no tools';
    console.log(`  [aura] ${options.name}: ${result.text.replace(/\s+/g, ' ').slice(0, 120)} (${used}, ${Math.round((Date.now() - started) / 1000)}s)`);

    // Steps saved for the user's OK that no message showed yet: show them now
    const waiting = await unannouncedApprovals();
    if (waiting.length > 0) {
      const what = waiting.length === 1 ? waiting[0].summary : `${waiting.length} things`;
      await messageUser({
        content: waiting.length === 1 ? "I'd like to do this, if you're okay with it:" : "A few things I'd like to do, if you're okay with them:",
        title: 'Aura needs your OK',
        body: what,
        tag: 'approvals',
        trigger: options.name,
      });
    }
    return result;
  } finally {
    running.delete(options.name);
  }
}

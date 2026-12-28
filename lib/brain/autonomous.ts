/**
 * Runs Aura on its own: a trigger (briefing, check-in, email triage) or a background task, done by
 * the autopilot agent (agents/autopilot.agent.ts), then shows any step that waits for the user's OK.
 *
 * One run per name at a time: a trigger checked every minute can't start a second copy while the
 * first is still working.
 */

import { askAgent } from './client';
import { unannouncedApprovals } from '../approvals';
import { messageUser } from '../chat-post';
import { hasModelKey } from '../model';

const running = new Set<string>();

export function isRunning(name: string): boolean {
  return running.has(name);
}

export async function runAutonomous(options: { name: string; goal: string; extraTools?: string[] }): Promise<{ text: string } | null> {
  if (running.has(options.name)) return null;
  // These runs read email and chats: never on the public keyless models
  if (!hasModelKey()) throw new Error('Working in the background needs a model key (OPENAI_API_KEY, or a free one such as GROQ_API_KEY)');
  running.add(options.name);
  const started = Date.now();
  try {
    const text = await askAgent('autopilot', {
      input: options.goal,
      threadId: `auto-${options.name}`,
      context: { trigger: options.name, tools: options.extraTools },
      signal: AbortSignal.timeout(5 * 60_000),
    });
    console.log(`  [aura] ${options.name}: ${text.replace(/\s+/g, ' ').slice(0, 120)} (${Math.round((Date.now() - started) / 1000)}s)`);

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
    return { text };
  } finally {
    running.delete(options.name);
  }
}

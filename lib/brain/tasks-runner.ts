/**
 * Runs the background tasks that are due (lib/tasks.ts), one at a time, and sends each result to
 * the main chat and the user's phone. Called every minute by the `task-runner` trigger's gate.
 */

import { claimDueTask, finishTask, type BackgroundTask } from '../tasks';
import { messageUser } from '../chat-post';
import { isRunning, runAutonomous } from './autonomous';

const RUNNER = 'task-runner';

function taskGoal(task: BackgroundTask): string {
  return `You're doing a background task the user gave you${task.repeat ? ` (it repeats ${task.repeat})` : ''}.

TASK: ${task.goal}

Do all of it with your tools. Then write your report to them as your final answer: it is sent to their chat and phone as it is, so write it as a message to them (warm, clear, the result first; Markdown is fine). Don't use notify-user. If part of it couldn't be done (a permission is off, something wasn't found), say what and what would fix it.${task.result ? `\n\nYour report last time, for comparison (say what changed): ${task.result.slice(0, 1500)}` : ''}`;
}

/** Starts the next due task in the background; true if one started */
export async function runDueTask(now = new Date()): Promise<boolean> {
  if (isRunning(RUNNER)) return false;
  const task = await claimDueTask(now);
  if (!task) return false;

  void (async () => {
    try {
      const result = await runAutonomous({ name: RUNNER, goal: taskGoal(task) });
      const report = result?.text.trim();
      if (!report) throw new Error('The run finished without a report');
      await finishTask(task.id, { result: report });
      await messageUser({
        content: report,
        title: `Done: ${task.title}`,
        body: report.replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').slice(0, 160),
        tag: `task-${task.id}`,
        trigger: RUNNER,
      });
    } catch (err) {
      const message = (err as Error).message;
      console.error(`  [aura] task "${task.title}" failed:`, message);
      const after = await finishTask(task.id, { error: message });
      if (after?.status === 'failed') {
        await messageUser({
          content: `I couldn't finish **${task.title}**: ${message}. Want me to try again?`,
          title: `Couldn't finish: ${task.title}`,
          body: message.slice(0, 160),
          tag: `task-${task.id}`,
          trigger: RUNNER,
        });
      }
    }
  })();
  return true;
}

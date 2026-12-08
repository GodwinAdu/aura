import { defineTool } from '@kernova/framework';
import { cancelTask, createTask, listTasks } from '../../lib/tasks';

export default defineTool({
  name: 'background-task',
  description: `Work on something in the background and report back in chat (and on their phone) when done: research, comparisons, planning, recurring check-ups ("every Friday, sum up my spending"). Use it when a request takes many steps, should happen later, or should repeat; for a quick answer, just answer. Write the goal with everything needed, since you won't see this conversation when it runs. Anything that sends or changes email or calendar on its own needs Autonomous mode in Settings; otherwise the task prepares drafts.`,
  parameters: {
    action: { type: 'string', description: 'create (default), list, or cancel', required: false, enum: ['create', 'list', 'cancel'] },
    goal: { type: 'string', description: 'For create: exactly what to do and what to report, with all details from the conversation', required: false },
    title: { type: 'string', description: 'For create: a short name ("Lagos flights")', required: false },
    when: { type: 'string', description: 'For create: when to start ("now" if empty, "tonight 8pm", "friday 17:00")', required: false },
    repeat: { type: 'string', description: 'For create: daily, weekdays, weekly, monthly, quarterly, or yearly', required: false },
    id: { type: 'string', description: 'For cancel: the task id or part of its title', required: false },
  },
  execute: async ({ action, goal, title, when, repeat, id }, ctx) => {
    const act = action ?? 'create';
    if (act === 'list') {
      const all = (await listTasks()).filter(t => t.status !== 'cancelled').slice(-20).reverse();
      return { tasks: all.map(t => ({ id: t.id, title: t.title, status: t.status, runAt: t.runAt, repeat: t.repeat, result: t.result?.slice(0, 300) })) };
    }
    if (act === 'cancel') {
      if (!id) return { error: 'id is required' };
      const task = await cancelTask(id);
      return task ? { cancelled: true, title: task.title } : { error: `No task matching "${id}".` };
    }
    if (!goal?.trim()) return { error: 'goal is required' };
    if (ctx.autonomous) return { error: 'Background tasks are started from chat, not from another background run.' };
    const task = await createTask({ goal, title, when: when === 'now' ? undefined : when, repeat });
    if ('error' in task) return task;
    ctx.log(`🧵 Task: ${task.title} at ${task.runAt}`);
    return { started: true, id: task.id, title: task.title, runAt: task.runAt, repeat: task.repeat ?? null, note: 'Tell the user you are on it and will message them with the result.' };
  },
});

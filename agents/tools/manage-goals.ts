import { defineTool } from '@kernova/framework';
import { collection, matches } from '../../lib/collections';

interface Goal {
  id: string;
  title: string;
  target?: string;
  /** As the user said it ("end of year", "2026-12-31") */
  deadline?: string;
  category: string;
  status: 'active' | 'completed';
  progress: Array<{ note: string; at: string }>;
  createdAt: string;
  completedAt?: string;
}

const goals = collection<Goal>('goals', 'goal', 2_000);

/** The goal the user means: by id, then exact title, then a title containing the words (active first) */
function findGoal(all: Goal[], id: unknown, title: unknown): Goal | undefined {
  if (id) return all.find(g => g.id === id);
  const wanted = String(title ?? '').trim().toLowerCase();
  if (!wanted) return undefined;
  const ordered = [...all.filter(g => g.status === 'active'), ...all.filter(g => g.status !== 'active')];
  return ordered.find(g => g.title.toLowerCase() === wanted) ?? ordered.find(g => matches(g.title, wanted));
}

const summary = (g: Goal) => ({
  id: g.id,
  title: g.title,
  status: g.status,
  ...(g.target && { target: g.target }),
  ...(g.deadline && { deadline: g.deadline }),
  category: g.category,
  updates: g.progress.length,
  ...(g.progress.length > 0 && { latest: g.progress[g.progress.length - 1] }),
  since: g.createdAt.slice(0, 10),
  ...(g.completedAt && { completedAt: g.completedAt.slice(0, 10) }),
});

export default defineTool({
  name: 'manage-goals',
  description: 'The user\'s goals: create one, log progress, mark it complete, list them, or delete one. Use when they set a goal, report progress ("ran 5K today"), or ask how they\'re doing.',
  parameters: {
    action: { type: 'string', description: 'create, update (log progress), complete, list, or delete', required: true, enum: ['create', 'update', 'complete', 'list', 'delete'] },
    title: { type: 'string', description: 'The goal (e.g., "Run a half marathon"); for update/complete/delete, words from its title', required: false },
    id: { type: 'string', description: 'The goal id (from list), instead of title', required: false },
    target: { type: 'string', description: 'For create/update: the target (e.g., "21 km", "GHS 5,000", "B2 level")', required: false },
    progress: { type: 'string', description: 'For update: what they did (e.g., "Ran 10 km in 58 minutes")', required: false },
    deadline: { type: 'string', description: 'For create/update: by when (e.g., "February 2027")', required: false },
    category: { type: 'string', description: 'For create: fitness, finance, career, education, personal, health, creative', required: false },
  },
  execute: async ({ action, title, id, target, progress, deadline, category }, ctx) => {
    const all = await goals.all();
    ctx.log(`🎯 Goals: ${action} ${title ?? id ?? ''}`);

    switch (action) {
      case 'create': {
        const name = String(title ?? '').trim();
        if (!name) return { created: false, error: 'What\'s the goal? Ask the user.' };
        const existing = all.find(g => g.status === 'active' && g.title.toLowerCase() === name.toLowerCase());
        if (existing) return { created: false, exists: true, goal: summary(existing), message: `"${existing.title}" is already one of their goals.` };
        const goal = await goals.add({
          title: name,
          ...(target ? { target: String(target) } : {}),
          ...(deadline ? { deadline: String(deadline) } : {}),
          category: String(category || 'personal').toLowerCase(),
          status: 'active',
          progress: [],
          createdAt: new Date().toISOString(),
        });
        return { created: true, goal: summary(goal), message: `🎯 New goal: "${goal.title}"${goal.deadline ? ` (by ${goal.deadline})` : ''}.` };
      }

      case 'update': {
        const goal = findGoal(all, id, title);
        if (!goal) return { updated: false, error: 'No goal matches that. Use action "list" to see them.', goals: all.filter(g => g.status === 'active').map(g => g.title) };
        if (!progress && !target && !deadline) return { updated: false, error: 'What progress should I log?' };
        const changes: Partial<Goal> = {
          ...(target ? { target: String(target) } : {}),
          ...(deadline ? { deadline: String(deadline) } : {}),
          ...(progress ? { progress: [...goal.progress, { note: String(progress), at: new Date().toISOString() }] } : {}),
        };
        const updated = (await goals.update(goal.id, changes))!;
        return { updated: true, goal: summary(updated), message: `📈 Logged for "${updated.title}"${progress ? `: ${progress}` : ''}.` };
      }

      case 'complete': {
        const goal = findGoal(all, id, title);
        if (!goal) return { completed: false, error: 'No goal matches that. Use action "list" to see them.' };
        const done = (await goals.update(goal.id, { status: 'completed', completedAt: new Date().toISOString() }))!;
        return { completed: true, goal: summary(done), message: `🎉 "${done.title}" is done!` };
      }

      case 'delete': {
        const goal = findGoal(all, id, title);
        if (!goal) return { deleted: false, error: 'No goal matches that.' };
        await goals.remove(goal.id);
        return { deleted: true, title: goal.title };
      }

      case 'list': {
        const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
        const active = all.filter(g => g.status === 'active').map(summary);
        const recentlyCompleted = all.filter(g => g.status === 'completed' && (g.completedAt ?? '') >= monthAgo).map(summary);
        return {
          active,
          recentlyCompleted,
          ...(active.length === 0 && recentlyCompleted.length === 0 && { message: 'No goals yet.' }),
        };
      }

      default:
        return { error: 'Unknown action. Use create, update, complete, list, or delete.' };
    }
  },
});

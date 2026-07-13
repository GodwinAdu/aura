import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'manage-goals',
  description: 'Create, update, or check progress on user goals. Use when the user sets goals, asks about progress, or wants to update milestones.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "create" (new goal), "update" (progress), "complete" (mark done), "list" (show all)',
      required: true,
    },
    title: {
      type: 'string',
      description: 'Goal title (e.g., "Run a marathon", "Save $5000", "Learn Spanish")',
      required: false,
    },
    target: {
      type: 'string',
      description: 'Target/milestone (e.g., "26.2 miles", "$5000", "B2 level")',
      required: false,
    },
    progress: {
      type: 'string',
      description: 'Current progress update (e.g., "Ran 5K today", "Saved $500 this month")',
      required: false,
    },
    deadline: {
      type: 'string',
      description: 'Deadline for the goal (e.g., "December 2025", "end of year")',
      required: false,
    },
    category: {
      type: 'string',
      description: 'Category: fitness, finance, career, education, personal, health, creative',
      required: false,
    },
  },
  execute: async ({ action, title, target, progress, deadline, category }, ctx) => {
    ctx.log(`🎯 Goal: ${action} — ${title || 'checking goals'}`);

    switch (action) {
      case 'create':
        return {
          action: 'created',
          goal: {
            id: `goal_${Date.now()}`,
            title,
            target: target || 'Not specified',
            deadline: deadline || 'No deadline',
            category: category || 'personal',
            progress: 0,
            createdAt: new Date().toISOString(),
          },
          message: `🎯 New goal created: "${title}"${deadline ? ` (due: ${deadline})` : ''}. I'll help you track this!`,
        };

      case 'update':
        return {
          action: 'updated',
          title,
          progress,
          message: `📈 Progress logged for "${title}": ${progress}. Keep going!`,
        };

      case 'complete':
        return {
          action: 'completed',
          title,
          message: `🎉 Congratulations! Goal "${title}" marked as complete! That's amazing.`,
        };

      case 'list':
        return {
          action: 'list',
          message: 'Retrieving your goals from memory...',
        };

      default:
        return { error: 'Unknown action. Use "create", "update", "complete", or "list".' };
    }
  },
});

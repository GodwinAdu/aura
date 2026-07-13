import { defineWorkflow } from '@kernova/framework';

export default defineWorkflow({
  name: 'weekly-review',
  description: 'Sunday evening review — summarizes the week, tracks goal progress, plans next week',
  trigger: { event: 'schedule.weekly', filter: { day: 'sunday' } },

  steps: [
    {
      name: 'review-accomplishments',
      description: 'Review what was accomplished this week',
      execute: async (ctx) => {
        ctx.log('🏆 Reviewing week accomplishments...');
        return { completed: [], highlights: [] };
      },
    },
    {
      name: 'review-health',
      description: 'Summarize health metrics for the week',
      execute: async (ctx) => {
        ctx.log('💚 Reviewing health stats...');
        return { avgSleep: null, exerciseDays: 0, moodAvg: null };
      },
    },
    {
      name: 'review-finance',
      description: 'Weekly spending summary',
      execute: async (ctx) => {
        ctx.log('💰 Reviewing spending...');
        return { totalSpent: 0, categories: {}, budgetStatus: 'on track' };
      },
    },
    {
      name: 'plan-next-week',
      description: 'Set priorities and plan for the coming week',
      execute: async (ctx) => {
        ctx.log('📋 Planning next week...');
        const accomplishments = ctx.previous['review-accomplishments'] as any;
        return {
          topPriorities: [],
          carryOver: [],
          focus: 'To be determined based on goals',
        };
      },
    },
    {
      name: 'compile-review',
      description: 'Create the weekly review summary',
      execute: async (ctx) => {
        return {
          type: 'weekly-review',
          accomplishments: ctx.previous['review-accomplishments'],
          health: ctx.previous['review-health'],
          finance: ctx.previous['review-finance'],
          nextWeek: ctx.previous['plan-next-week'],
          generatedAt: new Date().toISOString(),
        };
      },
    },
  ],
});

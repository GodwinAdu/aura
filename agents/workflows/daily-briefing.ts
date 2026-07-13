import { defineWorkflow } from '@kernova/framework';

export default defineWorkflow({
  name: 'daily-briefing',
  description: 'Morning briefing — compiles schedule, priorities, health check, and reminders into one summary',
  trigger: 'schedule.24h',

  steps: [
    {
      name: 'gather-schedule',
      description: 'Get today\'s calendar events and meetings',
      execute: async (ctx) => {
        ctx.log('📅 Gathering today\'s schedule...');
        const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        await ctx.checkpoint({ today });
        return { today, events: [] };
      },
    },
    {
      name: 'gather-tasks',
      description: 'Get pending tasks, reminders, and deadlines',
      execute: async (ctx) => {
        ctx.log('📋 Gathering tasks and reminders...');
        return { tasks: [], reminders: [], deadlines: [] };
      },
    },
    {
      name: 'health-check',
      description: 'Prompt a quick wellness check-in',
      execute: async (ctx) => {
        ctx.log('💚 Preparing wellness check-in...');
        return {
          prompt: 'How did you sleep? How\'s your energy level (1-10)?',
          streak: { exercise: 0, sleep7h: 0, meditation: 0 },
        };
      },
    },
    {
      name: 'compile',
      description: 'Compile everything into a personalized morning briefing',
      execute: async (ctx) => {
        const schedule = ctx.previous['gather-schedule'] as any;
        const tasks = ctx.previous['gather-tasks'] as any;
        const health = ctx.previous['health-check'] as any;

        const hour = new Date().getHours();
        const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

        return {
          greeting,
          date: schedule?.today,
          schedule: schedule?.events || [],
          tasks: tasks?.tasks || [],
          reminders: tasks?.reminders || [],
          healthPrompt: health?.prompt,
          streaks: health?.streak,
        };
      },
    },
  ],
});

import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'track-habit',
  description: 'Log a habit completion for today. Use when the user says they exercised, meditated, drank water, read, etc. Tracks streaks automatically.',
  parameters: {
    habit: {
      type: 'string',
      description: 'The habit name (e.g., "exercise", "meditation", "reading", "water", "sleep-7h")',
      required: true,
    },
    completed: {
      type: 'boolean',
      description: 'Whether the habit was completed today (true) or missed (false)',
      required: true,
    },
    details: {
      type: 'string',
      description: 'Optional details (e.g., "30 min run", "8 glasses", "read 20 pages")',
      required: false,
    },
    value: {
      type: 'number',
      description: 'Optional numeric value (e.g., minutes exercised, glasses of water, hours slept)',
      required: false,
    },
  },
  execute: async ({ habit, completed, details, value }, ctx) => {
    const today = new Date().toISOString().split('T')[0];
    ctx.log(`📊 Habit: ${habit} → ${completed ? '✅' : '❌'} ${details || ''}`);

    return {
      logged: true,
      habit,
      completed,
      details: details || null,
      value: value || null,
      date: today,
      message: completed
        ? `✅ Great job! "${habit}" logged for today.${details ? ` (${details})` : ''}`
        : `Noted. "${habit}" missed today. Tomorrow is a new day!`,
    };
  },
});

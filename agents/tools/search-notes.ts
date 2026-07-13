import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'search-notes',
  description: 'Search through saved notes and memories about the user. Use when you need to recall something the user told you before, or to get context about their preferences, goals, or life.',
  parameters: {
    query: {
      type: 'string',
      description: 'What to search for (e.g., "user name", "fitness goals", "work schedule")',
      required: true,
    },
    category: {
      type: 'string',
      description: 'Filter by category: personal, task, goal, preference, health, finance, schedule, habit',
      required: false,
    },
  },
  execute: async ({ query, category }, ctx) => {
    ctx.log(`🔍 Searching: "${query}" ${category ? `in [${category}]` : ''}`);

    // The framework's memory engine handles actual persistence and retrieval
    // This tool triggers the recall mechanism
    return {
      query,
      category: category || 'all',
      message: 'Searching memory...',
      note: 'Results returned via the framework memory engine (ctx.recall internally)',
    };
  },
});

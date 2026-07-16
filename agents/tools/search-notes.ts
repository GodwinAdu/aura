import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'search-notes',
  description: 'Search through saved notes and memories about the user. Use when you need to recall something the user told you before, or to get context about their preferences, goals, or life.',
  parameters: {
    query: {
      type: 'string',
      description: 'What to search for (e.g., "user name", "fitness goals", "work schedule", "processed-emails")',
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

    // Query the backend memory search endpoint
    try {
      const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';
      const params = new URLSearchParams({ q: query as string, limit: '20' });
      const res = await fetch(`${backendUrl}/memory/search?${params}`);

      if (res.ok) {
        const data = await res.json() as any;
        const entries = data.entries || [];

        if (entries.length === 0) {
          return {
            query,
            found: false,
            results: [],
            message: `No notes found matching "${query}"`,
          };
        }

        return {
          query,
          found: true,
          count: entries.length,
          results: entries.map((e: any) => ({
            content: e.content,
            tags: e.tags || [],
            date: e.createdAt,
          })),
          message: `Found ${entries.length} matching note(s)`,
        };
      }
    } catch (err: any) {
      ctx.log(`⚠️ Memory search failed: ${err.message}`);
    }

    // Fallback: return empty
    return {
      query,
      found: false,
      results: [],
      message: 'Memory search unavailable — no matching notes found.',
    };
  },
});

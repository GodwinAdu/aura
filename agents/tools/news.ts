import { defineTool } from '@kernova/framework';
import { isRealValue } from '../../lib/integrations';

export default defineTool({
  name: 'news',
  description: 'Get current news headlines. Use when the user asks about news, current events, or what\'s happening in the world.',
  parameters: {
    topic: {
      type: 'string',
      description: 'News topic or category: general, technology, business, science, health, sports, entertainment',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Specific search query (e.g., "AI regulation", "climate change")',
      required: false,
    },
  },
  execute: async ({ topic, query }, ctx) => {
    ctx.log(`📰 News: ${topic || query || 'top headlines'}`);

    // Use GNews API (free tier: 100 requests/day)
    try {
      let url = 'https://gnews.io/api/v4/top-headlines?lang=en&max=5';

      if (query) {
        url = `https://gnews.io/api/v4/search?q=${encodeURIComponent(query as string)}&lang=en&max=5`;
      } else if (topic && topic !== 'general') {
        url += `&topic=${topic}`;
      }

      // Check if user has a GNews API key
      const apiKey = ctx.env.GNEWS_API_KEY;
      if (isRealValue(apiKey)) {
        url += `&apikey=${apiKey}`;

        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const data = await res.json() as any;
          return {
            topic: topic || 'top headlines',
            articles: (data.articles || []).map((a: any) => ({
              title: a.title,
              description: a.description,
              source: a.source?.name,
              url: a.url,
              publishedAt: a.publishedAt,
            })),
          };
        }
      }

      // Without a GNews key: Kernova's own web search
      const subject = query || (topic && topic !== 'general' ? topic : 'world');
      const { useTool } = ctx as typeof ctx & { useTool: (name: string, params: Record<string, unknown>) => Promise<Record<string, unknown>> };
      const found = await useTool('web-search', { query: `${subject} latest news` });
      return { topic: topic || query || 'top headlines', ...found };
    } catch (err: any) {
      return { error: `News lookup failed: ${err.message}` };
    }
  },
});

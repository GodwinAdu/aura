import { defineTool } from '@kernova/framework';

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

    // Use GNews API (free tier: 100 requests/day, no key needed for basic)
    try {
      let url = 'https://gnews.io/api/v4/top-headlines?lang=en&max=5';

      if (query) {
        url = `https://gnews.io/api/v4/search?q=${encodeURIComponent(query as string)}&lang=en&max=5`;
      } else if (topic && topic !== 'general') {
        url += `&topic=${topic}`;
      }

      // Check if user has a GNews API key
      const apiKey = ctx.env.GNEWS_API_KEY;
      if (apiKey && apiKey !== 'your-gnews-key-here') {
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

      // Fallback: Use DuckDuckGo for news
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent((query || topic || 'latest news') as string)}&format=json&no_html=1`;
      const res = await fetch(ddgUrl, { signal: AbortSignal.timeout(5000) });

      if (res.ok) {
        const data = await res.json() as any;
        const results: any[] = [];

        if (data.RelatedTopics) {
          for (const t of data.RelatedTopics.slice(0, 5)) {
            if (t.Text && t.FirstURL) {
              results.push({
                title: t.Text.slice(0, 100),
                url: t.FirstURL,
                source: 'DuckDuckGo',
              });
            }
          }
        }

        return {
          topic: topic || query || 'general',
          articles: results,
          note: results.length === 0 ? 'No specific news found. Try a different topic.' : undefined,
        };
      }

      return { articles: [], note: 'News service unavailable. Try again later.' };
    } catch (err: any) {
      return { error: `News lookup failed: ${err.message}` };
    }
  },
});

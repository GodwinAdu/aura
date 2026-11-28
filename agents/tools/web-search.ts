import { defineTool } from '@kernova/framework';
import { isRealValue } from '../../lib/integrations';
import { openAiSearch } from '../../lib/openai-search';

export default defineTool({
  name: 'web-search',
  description: 'Search the web for current, real-time information. Returns titles, URLs, and content snippets from search results.',
  parameters: {
    query: {
      type: 'string',
      description: 'The search query',
      required: true,
    },
  },
  execute: async ({ query }, ctx) => {
    ctx.log(`Searching web for: ${query}`);

    // Tavily when it has a real key
    const tavilyKey = ctx.env.TAVILY_API_KEY;
    if (isRealValue(tavilyKey)) {
      try {
        const res = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: tavilyKey,
            query: query as string,
            max_results: 5,
            include_answer: true,
          }),
        });
        if (res.ok) {
          const data = await res.json() as any;
          return {
            answer: data.answer || null,
            results: (data.results || []).map((r: any) => ({
              title: r.title,
              url: r.url,
              content: r.content?.slice(0, 300),
            })),
          };
        }
      } catch {}
    }

    // OpenAI's web search, with the OpenAI key Aura already uses
    if (isRealValue(ctx.env.OPENAI_API_KEY)) {
      const found = await openAiSearch(`Search the web and answer briefly, with the key facts and numbers: ${query}`, ctx.env.OPENAI_API_KEY!);
      if (found) return found;
    }

    // Fallback: DuckDuckGo instant answer API (free, no key needed)
    try {
      const encoded = encodeURIComponent(query as string);
      const res = await fetch(`https://api.duckduckgo.com/?q=${encoded}&format=json&no_html=1&skip_disambig=1`);
      if (res.ok) {
        const data = await res.json() as any;
        const results: Array<{ title: string; url: string; content: string }> = [];

        // Abstract (main answer)
        if (data.Abstract) {
          results.push({ title: data.Heading || 'Answer', url: data.AbstractURL || '', content: data.Abstract });
        }

        // Related topics
        if (data.RelatedTopics) {
          for (const topic of data.RelatedTopics.slice(0, 5)) {
            if (topic.Text && topic.FirstURL) {
              results.push({ title: topic.Text.slice(0, 80), url: topic.FirstURL, content: topic.Text });
            }
          }
        }

        if (results.length > 0) {
          return { answer: data.Abstract || null, results };
        }
      }
    } catch {}

    // Final fallback: scrape DuckDuckGo HTML
    try {
      const encoded = encodeURIComponent(query as string);
      const res = await fetch(`https://html.duckduckgo.com/html/?q=${encoded}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KernovaBot/1.0)' },
      });
      if (res.ok) {
        const html = await res.text();
        const results: Array<{ title: string; url: string; content: string }> = [];

        // Simple regex extraction of search results
        const resultRegex = /<a[^>]*class="result__a"[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>([^<]*)/g;
        let match;
        while ((match = resultRegex.exec(html)) !== null && results.length < 5) {
          results.push({
            title: match[2].trim(),
            url: match[1],
            content: match[3].trim(),
          });
        }

        // Alternative simpler extraction
        if (results.length === 0) {
          const snippetRegex = /class="result__snippet"[^>]*>([^<]+)/g;
          const titleRegex = /class="result__a"[^>]*>([^<]+)/g;
          const titles: string[] = [];
          const snippets: string[] = [];
          let m;
          while ((m = titleRegex.exec(html)) !== null) titles.push(m[1]);
          while ((m = snippetRegex.exec(html)) !== null) snippets.push(m[1]);
          for (let i = 0; i < Math.min(titles.length, snippets.length, 5); i++) {
            results.push({ title: titles[i], url: '', content: snippets[i] });
          }
        }

        if (results.length > 0) {
          return { results };
        }
      }
    } catch {}

    return { results: [], message: 'No results found. Try a different query.' };
  },
});

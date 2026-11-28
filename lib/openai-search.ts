/**
 * Web search through OpenAI's built-in web_search tool (Responses API), with the OpenAI key Aura
 * already uses: a short answer plus its sources. Used by web-search and news when they have no
 * search key of their own.
 */

export interface SearchAnswer {
  answer: string;
  results: Array<{ title: string; url: string; content: string }>;
}

/** Null when the search fails, so callers can fall back to something else */
export async function openAiSearch(prompt: string, apiKey: string): Promise<SearchAnswer | null> {
  try {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', tools: [{ type: 'web_search' }], input: prompt }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) return null;
    const data = await res.json() as {
      output?: Array<{ type: string; content?: Array<{ type: string; text?: string; annotations?: Array<{ type: string; title?: string; url?: string }> }> }>;
    };
    const text = data.output?.find(o => o.type === 'message')?.content?.find(c => c.type === 'output_text');
    if (!text?.text) return null;
    const seen = new Set<string>();
    const results = (text.annotations ?? [])
      .filter(a => a.type === 'url_citation' && a.url && !seen.has(a.url) && seen.add(a.url))
      .slice(0, 6)
      .map(a => ({ title: a.title ?? a.url!, url: a.url!.replace(/[?&]utm_source=openai$/, ''), content: '' }));
    return { answer: text.text, results };
  } catch {
    return null;
  }
}

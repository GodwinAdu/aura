import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'scripture',
  description: 'Search and retrieve Bible scriptures by reference, keyword, or topic. Supports multiple translations.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "lookup" (get specific verse), "search" (find by keyword), "daily" (get daily reading), "random" (random encouraging verse)',
      required: true,
    },
    reference: {
      type: 'string',
      description: 'Bible reference for lookup (e.g., "John 3:16", "Psalm 23", "Proverbs 3:5-6")',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search keyword or topic (e.g., "courage", "love", "patience")',
      required: false,
    },
    translation: {
      type: 'string',
      description: 'Bible translation (default: "nwt" for New World Translation, also: "kjv", "niv", "esv")',
      required: false,
    },
  },
  execute: async ({ action, reference, query, translation }, ctx) => {
    ctx.log(`📖 Scripture: ${action} ${reference || query || ''}`);

    // Use the free Bible API
    const baseUrl = 'https://bible-api.com';

    switch (action) {
      case 'lookup': {
        if (!reference) return { error: 'reference required (e.g., "John 3:16")' };
        try {
          const trans = (translation as string) || 'kjv';
          const res = await fetch(`${baseUrl}/${encodeURIComponent(reference as string)}?translation=${trans}`);
          if (res.ok) {
            const data = await res.json() as any;
            return {
              reference: data.reference,
              text: data.text?.trim(),
              translation: data.translation_name,
              verses: data.verses?.length || 1,
            };
          }
          return { error: `Could not find "${reference}"` };
        } catch {
          return { error: 'Bible API unavailable' };
        }
      }

      case 'search': {
        if (!query) return { error: 'query required for search' };
        // Use web search as fallback for topic-based scripture finding
        try {
          const searchQuery = `Bible verse about ${query}`;
          const res = await fetch(`https://bible-api.com/${encodeURIComponent(query as string)}?translation=kjv`);
          if (res.ok) {
            const data = await res.json() as any;
            if (data.text) {
              return { reference: data.reference, text: data.text?.trim(), topic: query };
            }
          }
        } catch {}
        
        // Fallback: suggest well-known verses by topic
        const topicVerses: Record<string, string[]> = {
          courage: ['Joshua 1:9', 'Isaiah 41:10', 'Deuteronomy 31:6', 'Psalm 27:1'],
          love: ['1 Corinthians 13:4-7', '1 John 4:8', 'John 3:16', 'Romans 8:38-39'],
          patience: ['James 1:2-4', 'Romans 12:12', 'Psalm 37:7', 'Ecclesiastes 7:8'],
          peace: ['Philippians 4:6-7', 'Isaiah 26:3', 'John 14:27', 'Psalm 46:10'],
          strength: ['Philippians 4:13', 'Isaiah 40:31', 'Psalm 46:1', '2 Timothy 1:7'],
          wisdom: ['James 1:5', 'Proverbs 3:5-6', 'Proverbs 2:6', 'Psalm 111:10'],
          faith: ['Hebrews 11:1', 'Romans 10:17', 'Mark 11:24', 'Matthew 17:20'],
          anxiety: ['Philippians 4:6-7', '1 Peter 5:7', 'Matthew 6:25-34', 'Psalm 55:22'],
          hope: ['Romans 15:13', 'Jeremiah 29:11', 'Romans 8:28', 'Psalm 42:11'],
        };
        
        const key = Object.keys(topicVerses).find(k => (query as string).toLowerCase().includes(k));
        if (key) {
          return {
            topic: query,
            suggestedVerses: topicVerses[key],
            message: `Here are relevant verses about "${query}". Use the lookup action to read any of them.`,
          };
        }
        
        return { topic: query, message: `Try searching for a specific reference, or topics like: courage, love, patience, peace, strength, wisdom, faith, anxiety, hope` };
      }

      case 'daily': {
        // Get a daily verse (based on day of year)
        const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000);
        const dailyVerses = [
          'Psalm 118:24', 'Proverbs 3:5-6', 'Philippians 4:13', 'Isaiah 41:10',
          'Romans 8:28', 'Jeremiah 29:11', 'Psalm 23:1-3', 'Matthew 6:33',
          'Joshua 1:9', 'Psalm 46:10', 'Romans 12:2', '2 Timothy 1:7',
          'Psalm 119:105', 'Galatians 5:22-23', 'Hebrews 11:1', 'Isaiah 40:31',
        ];
        const verse = dailyVerses[dayOfYear % dailyVerses.length];
        
        try {
          const res = await fetch(`${baseUrl}/${encodeURIComponent(verse)}?translation=kjv`);
          if (res.ok) {
            const data = await res.json() as any;
            return { reference: data.reference, text: data.text?.trim(), type: 'daily', date: new Date().toLocaleDateString() };
          }
        } catch {}
        
        return { reference: verse, type: 'daily', message: 'Look up this verse for today\'s reading.' };
      }

      case 'random': {
        const encouraging = [
          'Psalm 23:4', 'Isaiah 43:2', 'Romans 8:38-39', 'Psalm 121:1-2',
          'Deuteronomy 31:8', 'Psalm 34:18', 'Matthew 11:28', '2 Corinthians 12:9',
        ];
        const verse = encouraging[Math.floor(Math.random() * encouraging.length)];
        
        try {
          const res = await fetch(`${baseUrl}/${encodeURIComponent(verse)}?translation=kjv`);
          if (res.ok) {
            const data = await res.json() as any;
            return { reference: data.reference, text: data.text?.trim(), type: 'encouraging' };
          }
        } catch {}
        
        return { reference: verse, type: 'encouraging' };
      }

      default:
        return { error: `Unknown action: "${action}". Available: lookup, search, daily, random` };
    }
  },
});

/**
 * Clipboard Tool
 * 
 * Read and write clipboard contents (via the user's browser session).
 * This tool works through the web interface where clipboard access is available.
 */

import { defineTool } from '@kernova/framework';
import { storageGet, storageSet } from '../../lib/storage';

interface ClipboardEntry {
  content: string;
  type: 'text' | 'url' | 'code' | 'other';
  timestamp: string;
  source?: string;
}

export default defineTool({
  name: 'clipboard',
  description: `Access clipboard contents — read what's been shared via clipboard, save for later, and manage clipboard history. Works through shared clipboard storage.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "read", "history", "save", "clear", "search"',
      required: true,
    },
    content: {
      type: 'string',
      description: 'Content to save to clipboard history',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for clipboard history',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, content, query, maxResults }, ctx) => {
    ctx.log(`📋 Clipboard: ${action}`);

    const STORAGE_KEY = 'clipboard_history';
    const limit = (maxResults as number) || 10;

    // Helper to detect content type
    const detectType = (text: string): ClipboardEntry['type'] => {
      if (/^https?:\/\//.test(text)) return 'url';
      if (/^(const|let|var|function|class|import|export|def |async |await )/.test(text) || 
          /[{}\[\]();]/.test(text) && text.includes('\n')) return 'code';
      return 'text';
    };

    // Get history
    const getHistory = async (): Promise<ClipboardEntry[]> => {
      return (await storageGet<ClipboardEntry[]>(STORAGE_KEY)) || [];
    };

    // Save history
    const saveHistory = async (history: ClipboardEntry[]) => {
      // Keep last 100 entries
      await storageSet(STORAGE_KEY, history.slice(0, 100));
    };

    switch (action) {
      case 'read': {
        const history = await getHistory();
        if (history.length === 0) {
          return {
            content: null,
            message: 'No clipboard content available. Content is added when you paste into the chat or use "save" action.',
          };
        }
        
        const latest = history[0];
        return {
          content: latest.content,
          type: latest.type,
          timestamp: latest.timestamp,
          historyCount: history.length,
        };
      }

      case 'history': {
        const history = await getHistory();
        
        return {
          entries: history.slice(0, limit).map((entry, index) => ({
            index,
            preview: entry.content.slice(0, 100) + (entry.content.length > 100 ? '...' : ''),
            type: entry.type,
            timestamp: entry.timestamp,
            fullContent: entry.content,
          })),
          count: Math.min(history.length, limit),
          totalCount: history.length,
        };
      }

      case 'save': {
        if (!content) return { error: 'content is required for save action' };

        const history = await getHistory();
        const entry: ClipboardEntry = {
          content: content as string,
          type: detectType(content as string),
          timestamp: new Date().toISOString(),
          source: 'aura',
        };

        // Add to front of history
        history.unshift(entry);
        await saveHistory(history);

        ctx.log(`✅ Saved to clipboard history`);
        return {
          saved: true,
          type: entry.type,
          preview: (content as string).slice(0, 100) + ((content as string).length > 100 ? '...' : ''),
          message: '✅ Saved to clipboard history',
        };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        const history = await getHistory();
        const searchLower = (query as string).toLowerCase();
        
        const matches = history
          .filter(entry => entry.content.toLowerCase().includes(searchLower))
          .slice(0, limit)
          .map((entry, index) => ({
            index,
            preview: entry.content.slice(0, 100) + (entry.content.length > 100 ? '...' : ''),
            type: entry.type,
            timestamp: entry.timestamp,
            fullContent: entry.content,
          }));

        return {
          results: matches,
          query,
          count: matches.length,
          message: matches.length > 0 
            ? `Found ${matches.length} matching entries`
            : 'No matches found in clipboard history',
        };
      }

      case 'clear': {
        await storageSet(STORAGE_KEY, []);
        ctx.log(`🗑️ Cleared clipboard history`);
        return {
          cleared: true,
          message: '✅ Clipboard history cleared',
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: read, history, save, search, clear` };
    }
  },
});

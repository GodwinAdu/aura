/**
 * Voice Memo Tool
 * 
 * Manage voice memos and transcriptions.
 * Transcriptions are processed via the transcribe API endpoint.
 */

import { defineTool } from '@kernova/framework';
import { storageGet, storageSet } from '../../lib/storage';

interface VoiceMemo {
  id: string;
  title?: string;
  transcription: string;
  duration?: number; // seconds
  createdAt: string;
  tags?: string[];
  summary?: string;
}

const STORAGE_KEY = 'voice_memos';

export default defineTool({
  name: 'voice-memo',
  description: `Manage voice memos — list, search, create, tag, and summarize transcribed voice recordings.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "list", "get", "create", "update", "delete", "search", "summarize"',
      required: true,
    },
    memoId: {
      type: 'string',
      description: 'Memo ID for specific memo operations',
      required: false,
    },
    title: {
      type: 'string',
      description: 'Title for the memo',
      required: false,
    },
    transcription: {
      type: 'string',
      description: 'Transcription text (for create)',
      required: false,
    },
    duration: {
      type: 'number',
      description: 'Recording duration in seconds',
      required: false,
    },
    tags: {
      type: 'string',
      description: 'Comma-separated tags for categorization',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for memos',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 20)',
      required: false,
    },
  },
  execute: async ({ action, memoId, title, transcription, duration, tags, query, maxResults }, ctx) => {
    ctx.log(`🎤 Voice Memo: ${action} ${memoId || query || ''}`);

    const getMemos = async (): Promise<VoiceMemo[]> => {
      return (await storageGet<VoiceMemo[]>(STORAGE_KEY)) || [];
    };

    const saveMemos = async (memos: VoiceMemo[]) => {
      await storageSet(STORAGE_KEY, memos);
    };

    const limit = (maxResults as number) || 20;

    switch (action) {
      case 'list': {
        const memos = await getMemos();
        
        return {
          memos: memos.slice(0, limit).map(m => ({
            id: m.id,
            title: m.title || 'Untitled',
            preview: m.transcription.slice(0, 100) + (m.transcription.length > 100 ? '...' : ''),
            duration: m.duration ? `${Math.floor(m.duration / 60)}:${(m.duration % 60).toString().padStart(2, '0')}` : null,
            createdAt: m.createdAt,
            tags: m.tags,
            hasSummary: !!m.summary,
          })),
          count: Math.min(memos.length, limit),
          totalCount: memos.length,
        };
      }

      case 'get': {
        if (!memoId) return { error: 'memoId is required for get action' };

        const memos = await getMemos();
        const memo = memos.find(m => m.id === memoId);
        
        if (!memo) return { error: 'Memo not found' };

        return {
          id: memo.id,
          title: memo.title || 'Untitled',
          transcription: memo.transcription,
          duration: memo.duration,
          createdAt: memo.createdAt,
          tags: memo.tags,
          summary: memo.summary,
        };
      }

      case 'create': {
        if (!transcription) return { error: 'transcription is required for create action' };

        const memos = await getMemos();
        const newMemo: VoiceMemo = {
          id: `memo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          title: title as string | undefined,
          transcription: transcription as string,
          duration: duration as number | undefined,
          createdAt: new Date().toISOString(),
          tags: tags ? (tags as string).split(',').map(t => t.trim()) : undefined,
        };

        memos.unshift(newMemo);
        await saveMemos(memos);

        ctx.log(`✅ Created voice memo: ${newMemo.id}`);
        return {
          created: true,
          id: newMemo.id,
          title: newMemo.title || 'Untitled',
          preview: newMemo.transcription.slice(0, 100),
          message: '🎤 Voice memo saved',
        };
      }

      case 'update': {
        if (!memoId) return { error: 'memoId is required for update action' };

        const memos = await getMemos();
        const index = memos.findIndex(m => m.id === memoId);
        
        if (index === -1) return { error: 'Memo not found' };

        if (title) memos[index].title = title as string;
        if (tags) memos[index].tags = (tags as string).split(',').map(t => t.trim());

        await saveMemos(memos);

        ctx.log(`✅ Updated voice memo: ${memoId}`);
        return {
          updated: true,
          id: memoId,
          title: memos[index].title,
          tags: memos[index].tags,
          message: '✅ Memo updated',
        };
      }

      case 'delete': {
        if (!memoId) return { error: 'memoId is required for delete action' };

        const memos = await getMemos();
        const index = memos.findIndex(m => m.id === memoId);
        
        if (index === -1) return { error: 'Memo not found' };

        memos.splice(index, 1);
        await saveMemos(memos);

        ctx.log(`🗑️ Deleted voice memo: ${memoId}`);
        return {
          deleted: true,
          memoId,
          message: '✅ Memo deleted',
        };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        const memos = await getMemos();
        const searchLower = (query as string).toLowerCase();

        const matches = memos.filter(m => 
          m.transcription.toLowerCase().includes(searchLower) ||
          m.title?.toLowerCase().includes(searchLower) ||
          m.tags?.some(t => t.toLowerCase().includes(searchLower)) ||
          m.summary?.toLowerCase().includes(searchLower)
        ).slice(0, limit);

        return {
          results: matches.map(m => ({
            id: m.id,
            title: m.title || 'Untitled',
            preview: m.transcription.slice(0, 100) + (m.transcription.length > 100 ? '...' : ''),
            createdAt: m.createdAt,
            tags: m.tags,
          })),
          query,
          count: matches.length,
        };
      }

      case 'summarize': {
        if (!memoId) return { error: 'memoId is required for summarize action' };

        const memos = await getMemos();
        const index = memos.findIndex(m => m.id === memoId);
        
        if (index === -1) return { error: 'Memo not found' };

        const memo = memos[index];
        
        // Generate a simple summary (in production, this would use the AI)
        const sentences = memo.transcription.split(/[.!?]+/).filter(s => s.trim());
        const summary = sentences.length <= 3 
          ? memo.transcription 
          : sentences.slice(0, 3).join('. ') + '.';

        // Extract potential action items
        const actionKeywords = /(?:need to|should|must|have to|will|going to|todo|reminder|remember to)/gi;
        const actionItems = sentences.filter(s => actionKeywords.test(s)).slice(0, 3);

        memos[index].summary = summary;
        await saveMemos(memos);

        return {
          id: memoId,
          title: memo.title || 'Untitled',
          summary,
          actionItems: actionItems.length > 0 ? actionItems : null,
          wordCount: memo.transcription.split(/\s+/).length,
          duration: memo.duration,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: list, get, create, update, delete, search, summarize` };
    }
  },
});

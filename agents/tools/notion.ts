import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'notion',
  description: `Full Notion management — search, pages, databases, blocks. Create, read, update pages and databases, add content blocks. Requires NOTION_TOKEN to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "search", "getPage", "createPage", "updatePage", "getDatabase", "queryDatabase", "createDatabase", "addBlock", "getBlocks"',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query for finding pages/databases',
      required: false,
    },
    pageId: {
      type: 'string',
      description: 'Page ID for page operations',
      required: false,
    },
    databaseId: {
      type: 'string',
      description: 'Database ID for database operations',
      required: false,
    },
    title: {
      type: 'string',
      description: 'Title for new pages or databases',
      required: false,
    },
    content: {
      type: 'string',
      description: 'Text content to add (for addBlock)',
      required: false,
    },
    properties: {
      type: 'string',
      description: 'JSON string of properties for creating/updating pages or database schema',
      required: false,
    },
    parentId: {
      type: 'string',
      description: 'Parent page ID or database ID for creating pages/databases',
      required: false,
    },
    blockType: {
      type: 'string',
      description: 'Block type for addBlock: "paragraph", "heading_1", "heading_2", "heading_3", "to_do", "bulleted_list_item", "numbered_list_item", "code", "quote", "divider"',
      required: false,
    },
    filter: {
      type: 'string',
      description: 'JSON string of filter object for queryDatabase',
      required: false,
    },
    sorts: {
      type: 'string',
      description: 'JSON string of sorts array for queryDatabase',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, query, pageId, databaseId, title, content, properties, parentId, blockType, filter, sorts, maxResults }, ctx) => {
    ctx.log(`📝 Notion: ${action} ${query || pageId || databaseId || ''}`);

    // ─── Permission Check ─────────────────────────────────────────────
    try {
      const settingsRes = await fetch('http://localhost:3000/api/settings', { signal: AbortSignal.timeout(2000) });
      if (settingsRes.ok) {
        const settings = await settingsRes.json() as any;

        const readActions = ['search', 'getPage', 'getDatabase', 'queryDatabase', 'getBlocks'];
        const writeActions = ['createPage', 'updatePage', 'createDatabase', 'addBlock'];

        if (readActions.includes(action as string) && settings.notion_read === false) {
          return { error: 'Reading Notion is disabled in settings.', blocked: true };
        }
        if (writeActions.includes(action as string) && settings.notion_write === false) {
          return { error: 'Writing to Notion is disabled in settings.', blocked: true };
        }
      }
    } catch { /* Settings unavailable — allow by default */ }

    // ─── Auth Check ───────────────────────────────────────────────────
    const token = process.env.NOTION_TOKEN;
    if (!token) {
      return { error: 'Notion not configured. Add NOTION_TOKEN to .env.local file.', action_needed: 'configure_notion' };
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28',
    };
    const limit = (maxResults as number) || 10;

    // ─── Actions ──────────────────────────────────────────────────────

    switch (action) {
      case 'search': {
        const payload: any = { page_size: limit };
        if (query) payload.query = query;

        const res = await fetch('https://api.notion.com/v1/search', {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) return { error: `Notion API error: ${res.status} ${await res.text()}` };
        const data = await res.json() as any;
        return {
          results: data.results?.map((r: any) => ({
            id: r.id,
            type: r.object,
            title: r.properties?.title?.title?.[0]?.plain_text || r.properties?.Name?.title?.[0]?.plain_text || r.title?.[0]?.plain_text || 'Untitled',
            url: r.url,
            lastEdited: r.last_edited_time,
          })) || [],
          count: data.results?.length || 0,
          message: `Found ${data.results?.length || 0} results${query ? ` for "${query}"` : ''}.`,
        };
      }

      case 'getPage': {
        if (!pageId) return { error: 'pageId is required for getPage action' };
        const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, { headers });
        if (!res.ok) return { error: `Failed to get page: ${res.status}` };
        const page = await res.json() as any;

        // Extract title from properties
        let pageTitle = 'Untitled';
        for (const [, prop] of Object.entries(page.properties || {})) {
          if ((prop as any).type === 'title' && (prop as any).title?.[0]) {
            pageTitle = (prop as any).title[0].plain_text;
            break;
          }
        }

        return {
          id: page.id,
          title: pageTitle,
          url: page.url,
          createdTime: page.created_time,
          lastEdited: page.last_edited_time,
          properties: page.properties,
          parent: page.parent,
        };
      }

      case 'createPage': {
        if (!parentId && !databaseId) return { error: 'parentId or databaseId is required for createPage' };

        const payload: any = { properties: {} };

        // Set parent
        if (databaseId) {
          payload.parent = { database_id: databaseId };
        } else {
          payload.parent = { page_id: parentId };
        }

        // Set title
        if (title) {
          if (databaseId) {
            // For database pages, title goes in the Name/title property
            payload.properties.Name = { title: [{ text: { content: title } }] };
          } else {
            payload.properties.title = { title: [{ text: { content: title } }] };
          }
        }

        // Merge additional properties
        if (properties) {
          try {
            const parsed = JSON.parse(properties as string);
            payload.properties = { ...payload.properties, ...parsed };
          } catch { return { error: 'Invalid properties JSON' }; }
        }

        // Add content as children blocks
        if (content) {
          payload.children = [{
            object: 'block',
            type: 'paragraph',
            paragraph: { rich_text: [{ type: 'text', text: { content: content as string } }] },
          }];
        }

        const res = await fetch('https://api.notion.com/v1/pages', {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) return { error: `Failed to create page: ${res.status} ${await res.text()}` };
        const page = await res.json() as any;
        return {
          created: true,
          id: page.id,
          url: page.url,
          message: `✅ Page created: "${title || 'Untitled'}"`,
        };
      }

      case 'updatePage': {
        if (!pageId) return { error: 'pageId is required for updatePage' };
        if (!properties) return { error: 'properties (JSON string) is required for updatePage' };

        let parsed: any;
        try {
          parsed = JSON.parse(properties as string);
        } catch { return { error: 'Invalid properties JSON' }; }

        const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
          method: 'PATCH', headers, body: JSON.stringify({ properties: parsed }),
        });
        if (!res.ok) return { error: `Failed to update page: ${res.status} ${await res.text()}` };
        const page = await res.json() as any;
        return {
          updated: true,
          id: page.id,
          url: page.url,
          message: `✅ Page updated.`,
        };
      }

      case 'getDatabase': {
        if (!databaseId) return { error: 'databaseId is required for getDatabase action' };
        const res = await fetch(`https://api.notion.com/v1/databases/${databaseId}`, { headers });
        if (!res.ok) return { error: `Failed to get database: ${res.status}` };
        const db = await res.json() as any;
        return {
          id: db.id,
          title: db.title?.[0]?.plain_text || 'Untitled',
          description: db.description?.[0]?.plain_text || '',
          properties: Object.fromEntries(
            Object.entries(db.properties || {}).map(([key, val]: [string, any]) => [key, { type: val.type, id: val.id }])
          ),
          url: db.url,
        };
      }

      case 'queryDatabase': {
        if (!databaseId) return { error: 'databaseId is required for queryDatabase action' };

        const payload: any = { page_size: limit };
        if (filter) {
          try { payload.filter = JSON.parse(filter as string); }
          catch { return { error: 'Invalid filter JSON' }; }
        }
        if (sorts) {
          try { payload.sorts = JSON.parse(sorts as string); }
          catch { return { error: 'Invalid sorts JSON' }; }
        }

        const res = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) return { error: `Failed to query database: ${res.status} ${await res.text()}` };
        const data = await res.json() as any;
        return {
          results: data.results?.map((r: any) => {
            // Extract title
            let itemTitle = 'Untitled';
            for (const [, prop] of Object.entries(r.properties || {})) {
              if ((prop as any).type === 'title' && (prop as any).title?.[0]) {
                itemTitle = (prop as any).title[0].plain_text;
                break;
              }
            }
            return { id: r.id, title: itemTitle, url: r.url, properties: r.properties, lastEdited: r.last_edited_time };
          }) || [],
          count: data.results?.length || 0,
          hasMore: data.has_more,
          message: `Found ${data.results?.length || 0} items in database.`,
        };
      }

      case 'createDatabase': {
        if (!parentId) return { error: 'parentId (parent page ID) is required for createDatabase' };
        if (!title) return { error: 'title is required for createDatabase' };

        let schema: any = {
          Name: { title: {} },
        };
        if (properties) {
          try { schema = { ...schema, ...JSON.parse(properties as string) }; }
          catch { return { error: 'Invalid properties JSON for database schema' }; }
        }

        const payload = {
          parent: { page_id: parentId },
          title: [{ type: 'text', text: { content: title as string } }],
          properties: schema,
        };

        const res = await fetch('https://api.notion.com/v1/databases', {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) return { error: `Failed to create database: ${res.status} ${await res.text()}` };
        const db = await res.json() as any;
        return {
          created: true,
          id: db.id,
          url: db.url,
          message: `✅ Database "${title}" created.`,
        };
      }

      case 'addBlock': {
        if (!pageId) return { error: 'pageId is required for addBlock action' };
        if (!content) return { error: 'content is required for addBlock action' };

        const type = (blockType as string) || 'paragraph';
        let block: any;

        if (type === 'divider') {
          block = { object: 'block', type: 'divider', divider: {} };
        } else if (type === 'to_do') {
          block = {
            object: 'block', type: 'to_do',
            to_do: { rich_text: [{ type: 'text', text: { content: content as string } }], checked: false },
          };
        } else if (type === 'code') {
          block = {
            object: 'block', type: 'code',
            code: { rich_text: [{ type: 'text', text: { content: content as string } }], language: 'plain text' },
          };
        } else if (type.startsWith('heading_')) {
          block = {
            object: 'block', type,
            [type]: { rich_text: [{ type: 'text', text: { content: content as string } }] },
          };
        } else {
          // paragraph, bulleted_list_item, numbered_list_item, quote
          block = {
            object: 'block', type,
            [type]: { rich_text: [{ type: 'text', text: { content: content as string } }] },
          };
        }

        const res = await fetch(`https://api.notion.com/v1/blocks/${pageId}/children`, {
          method: 'PATCH', headers, body: JSON.stringify({ children: [block] }),
        });
        if (!res.ok) return { error: `Failed to add block: ${res.status} ${await res.text()}` };
        return { success: true, blockType: type, message: `✅ ${type} block added to page.` };
      }

      case 'getBlocks': {
        if (!pageId) return { error: 'pageId is required for getBlocks action' };

        const res = await fetch(`https://api.notion.com/v1/blocks/${pageId}/children?page_size=${limit}`, { headers });
        if (!res.ok) return { error: `Failed to get blocks: ${res.status}` };
        const data = await res.json() as any;

        return {
          blocks: data.results?.map((b: any) => {
            const text = b[b.type]?.rich_text?.map((t: any) => t.plain_text).join('') || '';
            return { id: b.id, type: b.type, text, hasChildren: b.has_children };
          }) || [],
          count: data.results?.length || 0,
          hasMore: data.has_more,
          message: `Retrieved ${data.results?.length || 0} blocks from page.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: search, getPage, createPage, updatePage, getDatabase, queryDatabase, createDatabase, addBlock, getBlocks` };
    }
  },
});

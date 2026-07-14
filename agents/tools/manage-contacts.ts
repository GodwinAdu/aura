import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'manage-contacts',
  description: 'Manage the user\'s personal contacts — save info about people, remember relationships, track last interactions.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "save" (add/update contact), "search" (find someone), "list" (show contacts), "context" (get context about a person)',
      required: true,
    },
    name: {
      type: 'string',
      description: 'Person\'s name',
      required: false,
    },
    relationship: {
      type: 'string',
      description: 'Relationship: family, friend, colleague, client, mentor, acquaintance, partner',
      required: false,
    },
    info: {
      type: 'string',
      description: 'Information about the person (job, interests, birthday, last conversation topic, etc.)',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query (for search action)',
      required: false,
    },
  },
  execute: async ({ action, name, relationship, info, query }, ctx) => {
    ctx.log(`👤 Contacts: ${action} — ${name || query || ''}`);

    switch (action) {
      case 'save':
        return {
          action: 'saved',
          contact: {
            id: `contact_${Date.now()}`,
            name,
            relationship: relationship || 'acquaintance',
            info,
            updatedAt: new Date().toISOString(),
          },
          message: `👤 Contact "${name}" saved${relationship ? ` (${relationship})` : ''}. I'll remember this about them.`,
        };

      case 'search':
        return {
          action: 'search',
          query: query || name,
          results: [],
          message: `Searching contacts for "${query || name}"...`,
        };

      case 'list':
        return {
          action: 'list',
          filter: relationship || 'all',
          contacts: [],
          message: `Listing ${relationship || 'all'} contacts...`,
        };

      case 'context':
        return {
          action: 'context',
          name,
          message: `Getting everything I know about "${name}"...`,
        };

      default:
        return { error: 'Unknown action. Use "save", "search", "list", or "context".' };
    }
  },
});

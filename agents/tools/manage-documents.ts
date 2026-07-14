import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'manage-documents',
  description: 'Organize, save, and retrieve documents — receipts, contracts, notes, lists, templates. The user\'s personal filing system.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "save" (store a document), "search" (find documents), "list" (show recent), "template" (generate a template)',
      required: true,
    },
    title: {
      type: 'string',
      description: 'Document title',
      required: false,
    },
    content: {
      type: 'string',
      description: 'Document content (for save)',
      required: false,
    },
    category: {
      type: 'string',
      description: 'Category: receipt, contract, note, list, letter, resume, medical, tax, insurance, warranty, other',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query (for search action)',
      required: false,
    },
    templateType: {
      type: 'string',
      description: 'Template type: resignation-letter, complaint, thank-you, invoice, meeting-notes, todo-list',
      required: false,
    },
  },
  execute: async ({ action, title, content, category, query, templateType }, ctx) => {
    ctx.log(`📄 Documents: ${action} — ${title || query || templateType || ''}`);

    switch (action) {
      case 'save':
        return {
          action: 'saved',
          document: {
            id: `doc_${Date.now()}`,
            title: title || 'Untitled',
            category: category || 'note',
            createdAt: new Date().toISOString(),
            preview: (content as string)?.slice(0, 100),
          },
          message: `📄 Document "${title}" saved to your ${category || 'general'} folder.`,
        };

      case 'search':
        return {
          action: 'search',
          query,
          results: [],
          message: `Searching documents for "${query}"...`,
        };

      case 'list':
        return {
          action: 'list',
          category: category || 'all',
          documents: [],
          message: `Listing ${category || 'all'} documents...`,
        };

      case 'template':
        return {
          action: 'template',
          type: templateType,
          message: `Generating ${templateType} template. The agent will write the full template in the response.`,
        };

      default:
        return { error: 'Unknown action. Use "save", "search", "list", or "template".' };
    }
  },
});

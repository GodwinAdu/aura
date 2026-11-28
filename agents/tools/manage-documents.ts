import { defineTool } from '@kernova/framework';
import { collection, matches, words } from '../../lib/collections';

interface Doc {
  id: string;
  title: string;
  content: string;
  category: string;
  createdAt: string;
  updatedAt: string;
}

const docs = collection<Doc>('documents', 'doc', 2_000);
const MAX_CONTENT = 50_000;

/** A snippet of `content` around the first word of `query` */
function snippet(content: string, query: string): string {
  const lower = content.toLowerCase();
  const at = Math.max(0, Math.min(...words(query).map(w => lower.indexOf(w)).filter(i => i >= 0), content.length));
  const start = Math.max(0, at - 60);
  return `${start > 0 ? '…' : ''}${content.slice(start, start + 200).replace(/\s+/g, ' ')}${start + 200 < content.length ? '…' : ''}`;
}

export default defineTool({
  name: 'manage-documents',
  description: 'The user\'s personal filing system: save a document (receipt, contract, note, list, letter), search, list, open, or delete one. For templates (resignation letter, invoice...), write the template in your reply and offer to save it.',
  parameters: {
    action: { type: 'string', description: 'save, search, list, get, delete, or template', required: true, enum: ['save', 'search', 'list', 'get', 'delete', 'template'] },
    title: { type: 'string', description: 'Document title (save; or words from it for get/delete)', required: false },
    content: { type: 'string', description: 'For save: the full text', required: false },
    category: { type: 'string', description: 'For save: receipt, contract, note, list, letter, resume, medical, tax, insurance, warranty, other', required: false },
    query: { type: 'string', description: 'For search: words to look for', required: false },
    id: { type: 'string', description: 'Document id (from list or search), instead of title', required: false },
    templateType: { type: 'string', description: 'For template: resignation-letter, complaint, thank-you, invoice, meeting-notes, todo-list', required: false },
  },
  execute: async ({ action, title, content, category, query, id, templateType }, ctx) => {
    const all = await docs.all();
    const find = () => (id ? all.find(d => d.id === id) : all.find(d => d.title.toLowerCase() === String(title ?? '').trim().toLowerCase()) ?? (title ? all.find(d => matches(d.title, String(title))) : undefined));

    switch (action) {
      case 'save': {
        const name = String(title ?? '').trim();
        const text = String(content ?? '');
        if (!name || !text.trim()) return { saved: false, error: 'A document needs a title and content.' };
        if (text.length > MAX_CONTENT) return { saved: false, error: `That's too long to save (over ${MAX_CONTENT.toLocaleString()} characters).` };
        const now = new Date().toISOString();
        const existing = all.find(d => d.title.toLowerCase() === name.toLowerCase());
        const doc = existing
          ? (await docs.update(existing.id, { content: text, ...(category ? { category: String(category).toLowerCase() } : {}), updatedAt: now }))!
          : await docs.add({ title: name, content: text, category: String(category || 'other').toLowerCase(), createdAt: now, updatedAt: now });
        ctx.log(`📄 ${existing ? 'Updated' : 'Saved'}: ${name}`);
        return { saved: true, updated: Boolean(existing), id: doc.id, title: doc.title, category: doc.category };
      }

      case 'search': {
        const q = String(query ?? title ?? '').trim();
        if (!q) return { error: 'What should I search for?' };
        const found = all.filter(d => matches(`${d.title} ${d.category} ${d.content}`, q));
        return { results: found.slice(-20).reverse().map(d => ({ id: d.id, title: d.title, category: d.category, snippet: snippet(d.content, q) })), count: found.length };
      }

      case 'list': {
        const wanted = category ? String(category).toLowerCase() : null;
        const list = all.filter(d => !wanted || d.category === wanted);
        return {
          documents: list.slice(-30).reverse().map(d => ({ id: d.id, title: d.title, category: d.category, updated: d.updatedAt.slice(0, 10) })),
          count: list.length,
          ...(list.length === 0 && { message: 'No documents saved yet.' }),
        };
      }

      case 'get': {
        const doc = find();
        return doc ? { document: doc } : { found: false, message: 'No document matches that.' };
      }

      case 'delete': {
        const doc = find();
        if (!doc) return { deleted: false, error: 'No document matches that.' };
        await docs.remove(doc.id);
        return { deleted: true, title: doc.title };
      }

      case 'template':
        return {
          template: templateType ?? 'document',
          instructions: 'Write the full template in your reply, filled in with what you know about the user, then offer to save it with action "save".',
        };

      default:
        return { error: 'Unknown action. Use save, search, list, get, delete, or template.' };
    }
  },
});

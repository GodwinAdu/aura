import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'save-note',
  description: 'Save a note, fact, preference, or piece of information about the user. Use whenever the user shares something personal, sets a goal, or wants to remember something.',
  parameters: {
    content: {
      type: 'string',
      description: 'The information to save (be specific and include context)',
      required: true,
    },
    category: {
      type: 'string',
      description: 'Category: personal, task, goal, preference, health, finance, schedule, habit',
      required: false,
    },
    tags: {
      type: 'string',
      description: 'Comma-separated tags for easy retrieval later (e.g., "name,identity" or "meeting,work,monday")',
      required: false,
    },
  },
  execute: async ({ content, category, tags }, ctx) => {
    const tagList = tags ? (tags as string).split(',').map(t => t.trim()) : [];
    if (category) tagList.push(category as string);
    tagList.push('user-info');

    ctx.log(`💾 Saving: "${(content as string).slice(0, 60)}..." [${tagList.join(', ')}]`);

    return {
      saved: true,
      content,
      category: category || 'general',
      tags: tagList,
      timestamp: new Date().toISOString(),
      message: 'Noted! I\'ll remember this.',
    };
  },
});

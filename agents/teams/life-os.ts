import { defineTeam } from '@kernova/framework';

export default defineTeam({
  name: 'Life OS',
  description: 'Full life management team — coordinates across all domains of personal life',
  strategy: 'hierarchical',

  members: [
    {
      agent: 'assistant', // Aura is the lead (file: assistant.agent.ts)
      role: 'lead',
      description: 'Coordinates all specialists, maintains personal context, communicates with user',
      canDelegate: true,
      canApprove: true,
    },
    {
      agent: 'productivity',
      role: 'member',
      description: 'Scheduling, task management, daily planning, goals, time optimization',
      specialization: ['calendar', 'tasks', 'planning', 'goals', 'habits', 'schedule', 'meetings', 'deadlines'],
    },
    {
      agent: 'finance',
      role: 'member',
      description: 'Budget tracking, spending analysis, subscriptions, savings, bills, investments',
      specialization: ['money', 'budget', 'spending', 'savings', 'bills', 'subscriptions', 'income', 'expenses', 'investment'],
    },
    {
      agent: 'health',
      role: 'member',
      description: 'Exercise, sleep, nutrition, wellness habits, mental health, energy',
      specialization: ['exercise', 'sleep', 'nutrition', 'fitness', 'wellness', 'diet', 'workout', 'meditation', 'stress'],
    },
    {
      agent: 'knowledge',
      role: 'member',
      description: 'Research, learning, explanations, study help, current events, technical questions',
      specialization: ['research', 'learn', 'explain', 'study', 'news', 'science', 'technology', 'history', 'book'],
    },
    {
      agent: 'social',
      role: 'member',
      description: 'Email drafting, communication, contacts, relationships, networking',
      specialization: ['email', 'message', 'contact', 'relationship', 'communicate', 'networking', 'birthday', 'reply'],
    },
    {
      agent: 'lifestyle',
      role: 'member',
      description: 'Shopping, recipes, travel, home, recommendations, daily life logistics',
      specialization: ['shopping', 'recipe', 'travel', 'cooking', 'restaurant', 'gift', 'home', 'buy', 'recommend'],
    },
    {
      agent: 'spiritual',
      role: 'member',
      description: 'Bible reading, devotionals, ministry tracking, meeting prep, spiritual goals',
      specialization: ['bible', 'scripture', 'prayer', 'ministry', 'spiritual', 'faith', 'church', 'worship', 'devotional', 'meeting prep'],
    },
    {
      agent: 'developer',
      role: 'member',
      description: 'Code help, architecture, debugging, PR reviews, project management, tech decisions',
      specialization: ['code', 'programming', 'debug', 'architecture', 'deploy', 'git', 'api', 'database', 'testing', 'refactor', 'review'],
    },
    {
      agent: 'creative',
      role: 'member',
      description: 'Writing, content creation, brainstorming, design ideas, marketing copy',
      specialization: ['write', 'content', 'blog', 'creative', 'brainstorm', 'design', 'marketing', 'copy', 'story', 'presentation'],
    },
    {
      agent: 'career',
      role: 'member',
      description: 'Career growth, skills, interviews, salary, networking, professional development',
      specialization: ['career', 'job', 'interview', 'salary', 'skill', 'resume', 'linkedin', 'networking', 'promotion', 'professional'],
    },
  ],

  maxDelegationDepth: 3,
  taskTimeout: 180000, // 3 minutes for complex multi-domain queries
  requireLeadApproval: true,
});

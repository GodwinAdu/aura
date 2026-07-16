import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'career-tracker',
  description: 'Track career progress — skills inventory, learning goals, achievements, interview prep, and professional milestones.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "addSkill", "listSkills", "addAchievement", "setGoal", "interviewPrep", "salaryResearch"',
      required: true,
    },
    skill: {
      type: 'string',
      description: 'Skill name (for addSkill)',
      required: false,
    },
    level: {
      type: 'string',
      description: 'Proficiency level: "beginner", "intermediate", "advanced", "expert"',
      required: false,
    },
    achievement: {
      type: 'string',
      description: 'Achievement description (for addAchievement)',
      required: false,
    },
    goal: {
      type: 'string',
      description: 'Career goal description (for setGoal)',
      required: false,
    },
    role: {
      type: 'string',
      description: 'Job role for interview prep or salary research',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for skills or achievements',
      required: false,
    },
  },
  execute: async ({ action, skill, level, achievement, goal, role, query }, ctx) => {
    ctx.log(`🎯 Career: ${action} ${skill || achievement || role || ''}`);

    const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

    switch (action) {
      case 'addSkill': {
        if (!skill) return { error: 'skill name is required' };
        const content = `Skill: ${skill} — Level: ${level || 'intermediate'}`;
        try {
          await fetch(`${backendUrl}/memory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content, tags: ['career', 'skill', (level || 'intermediate')], namespace: 'career' }),
          });
        } catch {}
        return { added: true, skill, level: level || 'intermediate', message: `✅ Skill "${skill}" tracked at ${level || 'intermediate'} level.` };
      }

      case 'listSkills': {
        try {
          const res = await fetch(`${backendUrl}/memory/search?q=${encodeURIComponent((query as string) || 'skill')}&limit=20`);
          if (res.ok) {
            const data = await res.json() as any;
            const skills = (data.entries || []).filter((e: any) => e.tags?.includes('skill'));
            return { skills: skills.map((s: any) => s.content), count: skills.length };
          }
        } catch {}
        return { skills: [], message: 'No skills tracked yet. Use addSkill to start.' };
      }

      case 'addAchievement': {
        if (!achievement) return { error: 'achievement description is required' };
        const content = `Achievement: ${achievement} [${new Date().toLocaleDateString()}]`;
        try {
          await fetch(`${backendUrl}/memory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content, tags: ['career', 'achievement'], namespace: 'career' }),
          });
        } catch {}
        return { added: true, achievement, date: new Date().toLocaleDateString(), message: `✅ Achievement recorded: "${achievement}"` };
      }

      case 'setGoal': {
        if (!goal) return { error: 'goal description is required' };
        const content = `Career Goal: ${goal}`;
        try {
          await fetch(`${backendUrl}/memory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content, tags: ['career', 'goal'], namespace: 'career' }),
          });
        } catch {}
        return { set: true, goal, message: `✅ Career goal set: "${goal}"` };
      }

      case 'interviewPrep': {
        return {
          role: role || 'software engineer',
          prep: {
            behavioral: ['Tell me about yourself', 'Describe a challenge you overcame', 'Why this company?', 'Where do you see yourself in 5 years?'],
            technical: ['Depends on role — ask the agent to generate specific questions'],
            questions_to_ask: ['What does success look like in this role?', 'How is the team structured?', 'What are the biggest challenges?'],
            tips: ['Use STAR method for behavioral', 'Think out loud for technical', 'Research the company beforehand', 'Prepare 3-5 questions to ask'],
          },
          message: `Interview prep for "${role || 'software engineer'}". Ask me to generate specific technical questions or practice behavioral answers.`,
        };
      }

      case 'salaryResearch': {
        return {
          role: role || 'software engineer',
          note: 'Salary data requires web search for current market rates. Ask the knowledge agent to research current salary ranges.',
          tips: ['Research on Glassdoor, Levels.fyi, LinkedIn Salary', 'Consider: location, experience, company size, equity', 'Negotiate based on value delivered, not just market rate'],
          message: `For current salary data for "${role || 'software engineer'}", I can search the web. Want me to research current market rates?`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: addSkill, listSkills, addAchievement, setGoal, interviewPrep, salaryResearch` };
    }
  },
});

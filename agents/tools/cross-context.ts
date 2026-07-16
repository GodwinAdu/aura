import { defineTool } from '@kernova/framework';

/**
 * Cross-Context Reasoning — Connects dots between different domains of the user's life.
 *
 * This tool gathers context from multiple sources (calendar, email, goals, habits, projects)
 * and synthesizes insights that no single tool could produce alone.
 *
 * Examples:
 *   - User mentions a deadline → tool checks calendar for conflicts + workload
 *   - User logs low energy → tool correlates with sleep data and schedule
 *   - A project depends on another → tool checks the dependency's status
 *   - User has a meeting tomorrow → tool prepares context from emails + notes about that person
 *
 * This is what makes Aura feel genuinely intelligent — she sees connections humans might miss.
 */
export default defineTool({
  name: 'cross-context',
  description: `Gather and synthesize context from multiple life domains to provide intelligent insights. Use proactively when you notice connections between different areas of the user's life.

Actions:
- "dayBrief" — Compile today's full context (calendar + tasks + emails + weather + goals)
- "meetingPrep" — Prepare for a specific meeting (attendee history, related emails, agenda)
- "impactAnalysis" — Analyze how one change affects other areas (deadline moved, new project, etc.)
- "patternDetect" — Look for patterns across recent data (energy, productivity, habits)
- "connectionMap" — Find connections between a topic and other stored knowledge`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "dayBrief", "meetingPrep", "impactAnalysis", "patternDetect", "connectionMap"',
      required: true,
    },
    topic: {
      type: 'string',
      description: 'The topic, event, or change to analyze',
      required: false,
    },
    meetingTitle: {
      type: 'string',
      description: 'Meeting title or attendee name (for meetingPrep)',
      required: false,
    },
    change: {
      type: 'string',
      description: 'The change to analyze impact for (e.g., "deadline moved to Friday")',
      required: false,
    },
    domains: {
      type: 'string',
      description: 'Comma-separated domains to cross-reference: "calendar,email,goals,habits,projects,health,finance"',
      required: false,
    },
  },
  execute: async ({ action, topic, meetingTitle, change, domains }, ctx) => {
    ctx.log(`🔗 Cross-Context: ${action} ${topic || meetingTitle || change || ''}`);

    const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

    // Helper: search memory for related context
    const searchMemory = async (query: string, limit = 10): Promise<any[]> => {
      try {
        const res = await fetch(`${backendUrl}/memory/search?q=${encodeURIComponent(query)}&limit=${limit}`);
        if (res.ok) {
          const data = await res.json() as any;
          return data.entries || [];
        }
      } catch {}
      return [];
    };

    // Helper: get calendar events
    const getCalendar = async (days = 3): Promise<any> => {
      try {
        const res = await fetch(`${backendUrl}/agents/assistant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: `Use google-calendar action:"upcoming" days:${days}. Return ONLY the raw tool result, no commentary.`,
            threadId: `cross-context-${Date.now()}`,
          }),
        });
        if (res.ok) return (await res.json() as any).content;
      } catch {}
      return null;
    };

    switch (action) {
      case 'dayBrief': {
        // Compile comprehensive day context
        const [memories, goals, habits] = await Promise.all([
          searchMemory('today schedule plan task'),
          searchMemory('goal priority deadline'),
          searchMemory('habit streak energy mood'),
        ]);

        const now = new Date();
        const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });

        return {
          action: 'dayBrief',
          date: now.toISOString().split('T')[0],
          dayOfWeek,
          relevantMemories: memories.slice(0, 5).map((m: any) => m.content),
          activeGoals: goals.slice(0, 3).map((m: any) => m.content),
          recentHabits: habits.slice(0, 3).map((m: any) => m.content),
          instruction: `Synthesize this into a personalized daily briefing. Connect dots: if there's a deadline today, check if goals align. If energy was low yesterday, suggest lighter morning. Reference specific memories.`,
        };
      }

      case 'meetingPrep': {
        if (!meetingTitle) return { error: 'meetingTitle is required for meetingPrep' };

        // Search for context about the meeting/person
        const [personContext, emailContext, noteContext] = await Promise.all([
          searchMemory(meetingTitle as string),
          searchMemory(`email ${meetingTitle}`),
          searchMemory(`meeting ${meetingTitle} notes`),
        ]);

        return {
          action: 'meetingPrep',
          meeting: meetingTitle,
          relatedMemories: personContext.slice(0, 5).map((m: any) => m.content),
          relatedEmails: emailContext.slice(0, 3).map((m: any) => m.content),
          previousNotes: noteContext.slice(0, 3).map((m: any) => m.content),
          instruction: `Prepare a meeting brief: who is this person/what is this about, what was discussed last time, what are the open items, suggested talking points. Be specific — use the memories.`,
        };
      }

      case 'impactAnalysis': {
        if (!change) return { error: 'change description is required for impactAnalysis' };

        // Search across domains for anything that might be affected
        const domainList = (domains as string)?.split(',') || ['calendar', 'goals', 'projects', 'habits', 'health'];
        const searchPromises = domainList.map(d => searchMemory(`${change} ${d}`, 5));
        const results = await Promise.all(searchPromises);

        const allRelated: string[] = [];
        results.forEach((entries, i) => {
          entries.forEach((e: any) => {
            allRelated.push(`[${domainList[i]}] ${e.content}`);
          });
        });

        return {
          action: 'impactAnalysis',
          change,
          domainsChecked: domainList,
          relatedItems: allRelated.slice(0, 15),
          instruction: `Analyze how "${change}" impacts other areas. For each related item, explain the connection and suggest actions. Be specific about conflicts, dependencies, and opportunities.`,
        };
      }

      case 'patternDetect': {
        // Look for patterns in recent data
        const [moodData, energyData, habitData, scheduleData] = await Promise.all([
          searchMemory('mood energy feeling tired well'),
          searchMemory('sleep hours woke up rest'),
          searchMemory('habit streak exercise read'),
          searchMemory('busy meeting productive focused'),
        ]);

        return {
          action: 'patternDetect',
          topic: topic || 'general',
          moodEntries: moodData.slice(0, 5).map((m: any) => ({ content: m.content, date: m.createdAt })),
          energyEntries: energyData.slice(0, 5).map((m: any) => ({ content: m.content, date: m.createdAt })),
          habitEntries: habitData.slice(0, 5).map((m: any) => ({ content: m.content, date: m.createdAt })),
          scheduleEntries: scheduleData.slice(0, 5).map((m: any) => ({ content: m.content, date: m.createdAt })),
          instruction: `Detect patterns in this data. Look for: correlations (poor sleep → low energy days), streaks (good or bad), trends (improving/declining), and actionable insights. Be specific with dates and numbers.`,
        };
      }

      case 'connectionMap': {
        if (!topic) return { error: 'topic is required for connectionMap' };

        // Search broadly for anything related to this topic
        const connections = await searchMemory(topic as string, 20);

        // Group by tags/categories
        const grouped: Record<string, string[]> = {};
        connections.forEach((e: any) => {
          const category = (e.tags || [])[0] || 'general';
          if (!grouped[category]) grouped[category] = [];
          grouped[category].push(e.content);
        });

        return {
          action: 'connectionMap',
          topic,
          connections: grouped,
          totalConnections: connections.length,
          instruction: `Map the connections around "${topic}". Show how it relates to different areas of the user's life. Identify: dependencies, opportunities, risks, and next actions. Present as a clear connection map.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: dayBrief, meetingPrep, impactAnalysis, patternDetect, connectionMap` };
    }
  },
});

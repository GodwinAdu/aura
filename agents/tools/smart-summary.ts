import { defineTool } from '@kernova/framework';

/**
 * Smart Summarization Pipeline — Generates intelligent reports, not just lists.
 *
 * Instead of "here's what happened", produces:
 * - What MATTERS and what you should DO about it
 * - Prioritized by impact, not just recency
 * - Connects events to goals and priorities
 * - Includes actionable next steps
 */
export default defineTool({
  name: 'smart-summary',
  description: `Generate intelligent summarization reports — daily reviews, weekly reports, project status, or custom summaries. Reports are actionable, not just informational.

Actions:
- "daily" — End-of-day review: accomplishments, pending items, tomorrow's priorities
- "weekly" — Week in review: progress vs goals, patterns, next week focus
- "project" — Project status summary with blockers and next actions
- "inbox" — Intelligent email summary: what needs action vs what's informational
- "custom" — Custom summary based on a specific topic or time range`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "daily", "weekly", "project", "inbox", "custom"',
      required: true,
    },
    topic: {
      type: 'string',
      description: 'Topic for project or custom summary',
      required: false,
    },
    timeRange: {
      type: 'string',
      description: 'Time range: "today", "yesterday", "this-week", "last-week", "this-month"',
      required: false,
    },
    focus: {
      type: 'string',
      description: 'What to focus on: "actions", "decisions", "progress", "blockers", "all"',
      required: false,
    },
  },
  execute: async ({ action, topic, timeRange, focus }, ctx) => {
    ctx.log(`📊 Summary: ${action} ${topic || timeRange || ''}`);

    const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

    // Helper: search memory with multiple queries
    const searchMultiple = async (queries: string[]): Promise<any[]> => {
      const results: any[] = [];
      for (const q of queries) {
        try {
          const res = await fetch(`${backendUrl}/memory/search?q=${encodeURIComponent(q)}&limit=10`);
          if (res.ok) {
            const data = await res.json() as any;
            results.push(...(data.entries || []));
          }
        } catch {}
      }
      // Deduplicate by id
      const seen = new Set<string>();
      return results.filter(e => {
        if (seen.has(e.id)) return false;
        seen.add(e.id);
        return true;
      });
    };

    switch (action) {
      case 'daily': {
        const [tasks, goals, habits, conversations] = await Promise.all([
          searchMultiple(['task done completed finished', 'pending todo next']),
          searchMultiple(['goal progress milestone']),
          searchMultiple(['habit streak tracked logged']),
          searchMultiple(['meeting discussed decided']),
        ]);

        const now = new Date();
        return {
          type: 'daily',
          date: now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
          data: {
            accomplishments: tasks.filter((t: any) => t.content?.includes('done') || t.content?.includes('completed')).slice(0, 5).map((t: any) => t.content),
            pending: tasks.filter((t: any) => t.content?.includes('pending') || t.content?.includes('todo')).slice(0, 5).map((t: any) => t.content),
            goalProgress: goals.slice(0, 3).map((g: any) => g.content),
            habitsTracked: habits.slice(0, 3).map((h: any) => h.content),
            keyConversations: conversations.slice(0, 3).map((c: any) => c.content),
          },
          instruction: `Create an intelligent end-of-day report. Don't just list what happened — analyze it:
1. What was accomplished vs planned (% completion)
2. What's carrying over to tomorrow (and why)
3. Key decisions made today
4. Tomorrow's top 3 priorities (based on urgency + goal alignment)
5. One insight or pattern you noticed
Format as a clean, scannable report.`,
        };
      }

      case 'weekly': {
        const [weekTasks, weekGoals, weekPatterns, weekHighlights] = await Promise.all([
          searchMultiple(['completed this week finished accomplished']),
          searchMultiple(['goal weekly progress target']),
          searchMultiple(['pattern trend noticed improvement']),
          searchMultiple(['highlight win achievement success']),
        ]);

        return {
          type: 'weekly',
          data: {
            completions: weekTasks.slice(0, 8).map((t: any) => t.content),
            goalStatus: weekGoals.slice(0, 5).map((g: any) => g.content),
            patterns: weekPatterns.slice(0, 3).map((p: any) => p.content),
            highlights: weekHighlights.slice(0, 3).map((h: any) => h.content),
          },
          instruction: `Create a weekly review report. Include:
1. Progress vs goals (what % achieved)
2. Top 3 wins this week
3. What didn't get done and why
4. Patterns noticed (productivity, habits, energy)
5. Next week's focus areas (max 3)
6. One thing to celebrate
Be specific — reference actual accomplishments and numbers where possible.`,
        };
      }

      case 'project': {
        if (!topic) return { error: 'topic (project name) is required for project summary' };

        const projectData = await searchMultiple([
          `${topic} progress update`,
          `${topic} blocker issue problem`,
          `${topic} decision made`,
          `${topic} next step action`,
        ]);

        return {
          type: 'project',
          project: topic,
          data: {
            updates: projectData.slice(0, 10).map((d: any) => d.content),
          },
          instruction: `Create a project status report for "${topic}". Include:
1. Current status (on track / at risk / blocked)
2. Recent progress (what was done)
3. Blockers and risks
4. Key decisions needed
5. Next 3 actions with priorities
Be concise but specific.`,
        };
      }

      case 'inbox': {
        // This will be used with actual email data from gmail tool
        return {
          type: 'inbox',
          instruction: `Create an intelligent inbox summary. Categorize emails into:
1. 🔴 REQUIRES ACTION (reply needed, deadline, approval)
2. 🟡 FYI / INFORMATIONAL (updates, newsletters worth reading)
3. ⚪ SKIP (promotional, automated, already handled)

For action items, suggest specific next steps.
For FYI, give 1-sentence summary each.
Skip everything else entirely.`,
        };
      }

      case 'custom': {
        if (!topic) return { error: 'topic is required for custom summary' };

        const customData = await searchMultiple([
          topic as string,
          `${topic} update`,
          `${topic} summary`,
        ]);

        return {
          type: 'custom',
          topic,
          timeRange: timeRange || 'all',
          focus: focus || 'all',
          data: customData.slice(0, 15).map((d: any) => d.content),
          instruction: `Create a focused summary about "${topic}" (time range: ${timeRange || 'all'}, focus: ${focus || 'all'}). Be actionable — end with concrete next steps.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: daily, weekly, project, inbox, custom` };
    }
  },
});

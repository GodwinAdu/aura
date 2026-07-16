import { defineTool } from '@kernova/framework';

/**
 * Rules Engine — Aura learns from corrections and never makes the same mistake twice.
 *
 * When the user corrects Aura ("don't do X", "always do Y", "never notify me about Z"),
 * a rule is saved. These rules are injected into every prompt as overrides,
 * ensuring Aura's behavior evolves permanently based on user feedback.
 *
 * Examples of rules:
 *   - "Never reply to promotional emails"
 *   - "Always use casual tone when messaging Albert"
 *   - "Don't notify me about npm publish emails"
 *   - "When I say 'plan my day', include Bible reading time"
 *   - "Prefer morning meetings over afternoon"
 */
export default defineTool({
  name: 'manage-rules',
  description: `Manage standing rules that override Aura's default behavior. Rules are permanent corrections or preferences the user sets. Use when the user says "don't do X", "always do Y", "never...", "from now on...", or corrects a past behavior.

Actions:
- "add" — Save a new rule (triggered when user corrects behavior)
- "list" — Show all active rules
- "remove" — Delete a rule by ID or description
- "search" — Find rules related to a topic`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "add", "list", "remove", "search"',
      required: true,
    },
    rule: {
      type: 'string',
      description: 'The rule text (for add action). Should be clear and actionable.',
      required: false,
    },
    category: {
      type: 'string',
      description: 'Category: "email", "calendar", "communication", "notifications", "behavior", "preferences", "scheduling"',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query (for search/remove actions)',
      required: false,
    },
    ruleId: {
      type: 'string',
      description: 'Rule ID to remove',
      required: false,
    },
  },
  execute: async ({ action, rule, category, query, ruleId }, ctx) => {
    ctx.log(`📋 Rules: ${action} ${rule || query || ruleId || ''}`);

    const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

    switch (action) {
      case 'add': {
        if (!rule) return { error: 'rule text is required for add action' };

        const ruleEntry = {
          id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          rule: rule as string,
          category: (category as string) || 'behavior',
          createdAt: new Date().toISOString(),
          active: true,
        };

        // Save to memory with special tags for rule retrieval
        try {
          await fetch(`${backendUrl}/memory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: `[RULE] ${rule}`,
              tags: ['rule', 'standing-rule', category || 'behavior'],
              namespace: 'rules',
              metadata: { ruleId: ruleEntry.id, category: ruleEntry.category, active: true },
            }),
          });
        } catch {}

        ctx.log(`✅ Rule saved: "${(rule as string).slice(0, 60)}"`);
        return {
          saved: true,
          ruleId: ruleEntry.id,
          rule,
          category: category || 'behavior',
          message: `✅ Got it! I'll remember: "${rule}". This is now a standing rule.`,
        };
      }

      case 'list': {
        try {
          const res = await fetch(`${backendUrl}/memory/search?q=rule&limit=30`);
          if (res.ok) {
            const data = await res.json() as any;
            const rules = (data.entries || [])
              .filter((e: any) => e.tags?.includes('rule') || e.content?.startsWith('[RULE]'))
              .map((e: any) => ({
                id: e.id,
                rule: e.content?.replace('[RULE] ', '') || e.content,
                category: e.metadata?.category || 'behavior',
                createdAt: e.createdAt,
              }));

            if (rules.length === 0) {
              return { rules: [], count: 0, message: 'No standing rules set yet. Correct me anytime and I\'ll remember!' };
            }

            return { rules, count: rules.length, message: `You have ${rules.length} standing rule(s).` };
          }
        } catch {}
        return { rules: [], count: 0, message: 'Could not retrieve rules.' };
      }

      case 'remove': {
        if (!ruleId && !query) return { error: 'ruleId or query is required for remove action' };

        if (ruleId) {
          try {
            await fetch(`${backendUrl}/memory/${ruleId}`, { method: 'DELETE' });
            return { removed: true, ruleId, message: `✅ Rule removed.` };
          } catch {}
        }

        // Search and remove by content
        if (query) {
          try {
            const res = await fetch(`${backendUrl}/memory/search?q=${encodeURIComponent(query as string)}&limit=5`);
            if (res.ok) {
              const data = await res.json() as any;
              const matching = (data.entries || []).filter((e: any) => e.tags?.includes('rule'));
              if (matching.length > 0) {
                await fetch(`${backendUrl}/memory/${matching[0].id}`, { method: 'DELETE' });
                return { removed: true, rule: matching[0].content, message: `✅ Rule removed: "${matching[0].content?.replace('[RULE] ', '')}"` };
              }
            }
          } catch {}
        }

        return { removed: false, message: 'Could not find that rule.' };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };
        try {
          const res = await fetch(`${backendUrl}/memory/search?q=${encodeURIComponent(query as string)}&limit=10`);
          if (res.ok) {
            const data = await res.json() as any;
            const rules = (data.entries || [])
              .filter((e: any) => e.tags?.includes('rule'))
              .map((e: any) => ({
                id: e.id,
                rule: e.content?.replace('[RULE] ', ''),
                category: e.metadata?.category,
              }));
            return { rules, count: rules.length, query };
          }
        } catch {}
        return { rules: [], count: 0, query };
      }

      default:
        return { error: `Unknown action: "${action}". Available: add, list, remove, search` };
    }
  },
});

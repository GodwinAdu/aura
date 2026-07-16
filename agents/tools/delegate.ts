import { defineTool } from '@kernova/framework';

/**
 * Delegation Tool — Allows Aura (the lead agent) to delegate tasks
 * to specialist agents in the Life OS team.
 *
 * When Aura receives a domain-specific request, she can delegate it
 * to the specialist who has deeper instructions and context for that domain.
 * The specialist processes the request and returns the result to Aura,
 * who presents it to the user.
 */
export default defineTool({
  name: 'delegate',
  description: `Delegate a task to a specialist agent on the team. Use when a request falls clearly into a specialist's domain.

SPECIALISTS AVAILABLE:
- "productivity" — scheduling, daily planning, tasks, goals, time management, habits
- "finance" — budgets, spending, expenses, savings, subscriptions, bills
- "health" — exercise, sleep, nutrition, wellness, mood, energy, fitness
- "knowledge" — research, learning, explanations, study, news, technical questions
- "social" — email drafts, communication style, contacts, relationships, networking
- "lifestyle" — shopping, recipes, travel, home, recommendations
- "spiritual" — Bible reading, devotionals, ministry tracking, meeting prep, prayer, faith goals
- "developer" — code help, architecture, debugging, PR reviews, project management, tech decisions
- "creative" — writing, content creation, brainstorming, design ideas, marketing copy, storytelling
- "career" — career growth, skills, interviews, salary, networking, professional development

WHEN TO DELEGATE:
- User asks for a detailed budget plan → delegate to "finance"
- User asks for a workout plan → delegate to "health"
- User asks to plan their week → delegate to "productivity"
- User asks to research a topic in depth → delegate to "knowledge"
- User asks to draft a professional email → delegate to "social"
- User asks for Bible study help → delegate to "spiritual"
- User asks for code review or debugging → delegate to "developer"
- User asks to write a blog post or brainstorm → delegate to "creative"
- User asks about interview prep or career advice → delegate to "career"

WHEN NOT TO DELEGATE:
- Simple questions you can answer yourself (what's the weather, what's my name)
- Multi-domain questions (handle yourself with tools)
- Quick tool calls (just use the tool directly)
- Casual conversation`,
  parameters: {
    specialist: {
      type: 'string',
      description: 'Which specialist to delegate to: "productivity", "finance", "health", "knowledge", "social", "lifestyle", "spiritual", "developer", "creative", "career"',
      required: true,
    },
    task: {
      type: 'string',
      description: 'The specific task or question to delegate. Be clear and include all context the specialist needs.',
      required: true,
    },
    context: {
      type: 'string',
      description: 'Additional context from the conversation that the specialist should know (e.g., user preferences, previous answers)',
      required: false,
    },
  },
  execute: async ({ specialist, task, context }, ctx) => {
    const validSpecialists = ['productivity', 'finance', 'health', 'knowledge', 'social', 'lifestyle', 'spiritual', 'developer', 'creative', 'career'];

    if (!validSpecialists.includes(specialist as string)) {
      return {
        error: `Unknown specialist "${specialist}". Available: ${validSpecialists.join(', ')}`,
      };
    }

    ctx.log(`🔀 Delegating to ${specialist}: "${(task as string).slice(0, 60)}..."`);

    try {
      const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';
      const fullInput = context
        ? `${task}\n\nContext from lead agent: ${context}`
        : task as string;

      const res = await fetch(`${backendUrl}/agents/${specialist}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: fullInput,
          threadId: `delegate_${specialist}_${Date.now()}`,
        }),
      });

      if (res.ok) {
        const data = await res.json() as any;
        ctx.log(`✅ ${specialist} responded (${data.metadata?.durationMs || 0}ms)`);
        return {
          specialist,
          response: data.content,
          delegated: true,
          durationMs: data.metadata?.durationMs,
        };
      } else {
        return {
          specialist,
          error: `Specialist "${specialist}" returned status ${res.status}`,
          delegated: false,
        };
      }
    } catch (err: any) {
      ctx.log(`⚠️ Delegation to ${specialist} failed: ${err.message}`);
      return {
        specialist,
        error: `Could not reach specialist: ${err.message}`,
        delegated: false,
      };
    }
  },
});

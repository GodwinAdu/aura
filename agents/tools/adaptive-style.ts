import { defineTool } from '@kernova/framework';

/**
 * Adaptive Communication Style — Aura learns and mirrors the user's communication patterns.
 *
 * After observing the user's messages over time, builds a "communication profile":
 * - Message length preference (short/medium/long)
 * - Emoji usage (heavy/moderate/none)
 * - Formality level (casual/professional/mixed)
 * - Vocabulary patterns (technical terms, slang, etc.)
 * - Greeting style (hey/hi/hello/none)
 * - Sign-off style (thanks/cheers/none)
 *
 * The agent uses this profile to match the user's style naturally.
 */
export default defineTool({
  name: 'adaptive-style',
  description: `Analyze and adapt to the user's communication style. Learn their preferred tone, length, emoji use, and formality to mirror them naturally.

Actions:
- "analyze" — Analyze recent messages to build/update communication profile
- "getProfile" — Get the current communication profile
- "apply" — Get style guidelines for the current response`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "analyze", "getProfile", "apply"',
      required: true,
    },
    messages: {
      type: 'string',
      description: 'Recent user messages to analyze (JSON array of strings) — for analyze action',
      required: false,
    },
    responseType: {
      type: 'string',
      description: 'What type of response to style: "greeting", "answer", "notification", "report"',
      required: false,
    },
  },
  execute: async ({ action, messages, responseType }, ctx) => {
    ctx.log(`🎨 Style: ${action}`);

    const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

    switch (action) {
      case 'analyze': {
        // Analyze message patterns
        let msgArray: string[] = [];
        if (messages) {
          try { msgArray = JSON.parse(messages as string); } catch { msgArray = [(messages as string)]; }
        }

        if (msgArray.length === 0) {
          return { error: 'No messages to analyze. Provide recent user messages.' };
        }

        // Compute style metrics
        const avgLength = msgArray.reduce((sum, m) => sum + m.length, 0) / msgArray.length;
        const emojiCount = msgArray.reduce((sum, m) => sum + (m.match(/[\u{1F600}-\u{1F6FF}]/gu) || []).length, 0);
        const hasSlang = msgArray.some(m => /\b(gonna|wanna|gotta|kinda|btw|lol|haha|yep|nope)\b/i.test(m));
        const hasFormal = msgArray.some(m => /\b(please|kindly|regards|sincerely|would you)\b/i.test(m));
        const avgWords = msgArray.reduce((sum, m) => sum + m.split(/\s+/).length, 0) / msgArray.length;

        const profile = {
          lengthPreference: avgLength < 50 ? 'short' : avgLength < 150 ? 'medium' : 'long',
          avgWordCount: Math.round(avgWords),
          emojiUsage: emojiCount > msgArray.length ? 'heavy' : emojiCount > 0 ? 'moderate' : 'none',
          formality: hasFormal && !hasSlang ? 'professional' : hasSlang && !hasFormal ? 'casual' : 'mixed',
          usesSlang: hasSlang,
          usesEmoji: emojiCount > 0,
          messagesAnalyzed: msgArray.length,
          updatedAt: new Date().toISOString(),
        };

        // Save profile to memory
        try {
          await fetch(`${backendUrl}/memory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: `[STYLE-PROFILE] ${JSON.stringify(profile)}`,
              tags: ['style-profile', 'communication', 'adaptive'],
              namespace: 'style',
              metadata: profile,
            }),
          });
        } catch {}

        return {
          profile,
          message: `Communication profile updated: ${profile.formality} style, ${profile.lengthPreference} messages, ${profile.emojiUsage} emoji use.`,
        };
      }

      case 'getProfile': {
        try {
          const res = await fetch(`${backendUrl}/memory/search?q=style-profile&limit=1`);
          if (res.ok) {
            const data = await res.json() as any;
            const profileEntry = (data.entries || []).find((e: any) => e.tags?.includes('style-profile'));
            if (profileEntry?.metadata) {
              return { profile: profileEntry.metadata, found: true };
            }
          }
        } catch {}
        return { profile: null, found: false, message: 'No style profile yet. Need more messages to learn from.' };
      }

      case 'apply': {
        // Get profile and return style guidelines for current response
        let profile: any = null;
        try {
          const res = await fetch(`${backendUrl}/memory/search?q=style-profile&limit=1`);
          if (res.ok) {
            const data = await res.json() as any;
            const entry = (data.entries || []).find((e: any) => e.tags?.includes('style-profile'));
            if (entry?.metadata) profile = entry.metadata;
          }
        } catch {}

        if (!profile) {
          return { guidelines: 'No profile available. Use balanced defaults.', hasProfile: false };
        }

        const guidelines: string[] = [];
        if (profile.lengthPreference === 'short') guidelines.push('Keep responses concise and to the point');
        if (profile.lengthPreference === 'long') guidelines.push('Provide detailed, thorough responses');
        if (profile.emojiUsage === 'heavy') guidelines.push('Use emojis naturally in responses');
        if (profile.emojiUsage === 'none') guidelines.push('Avoid emojis — user prefers plain text');
        if (profile.formality === 'casual') guidelines.push('Use casual, friendly tone — slang is OK');
        if (profile.formality === 'professional') guidelines.push('Maintain professional tone — avoid slang');

        return {
          guidelines: guidelines.join('. ') + '.',
          profile,
          responseType: responseType || 'answer',
          hasProfile: true,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: analyze, getProfile, apply` };
    }
  },
});

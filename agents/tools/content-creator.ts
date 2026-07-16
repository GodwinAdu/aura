import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'content-creator',
  description: 'Create content — blog posts, social media posts, newsletters, presentations, product descriptions, and more.',
  parameters: {
    type: {
      type: 'string',
      description: 'Content type: "blog", "social", "newsletter", "presentation", "product", "email-campaign", "thread", "script"',
      required: true,
    },
    topic: {
      type: 'string',
      description: 'What the content is about',
      required: true,
    },
    tone: {
      type: 'string',
      description: 'Tone: "professional", "casual", "witty", "inspirational", "technical", "storytelling"',
      required: false,
    },
    audience: {
      type: 'string',
      description: 'Target audience (e.g., "developers", "beginners", "executives", "general public")',
      required: false,
    },
    length: {
      type: 'string',
      description: 'Desired length: "short" (1-2 paragraphs), "medium" (3-5 paragraphs), "long" (full article)',
      required: false,
    },
    platform: {
      type: 'string',
      description: 'Platform for social content: "twitter", "linkedin", "instagram", "facebook", "youtube"',
      required: false,
    },
  },
  execute: async ({ type, topic, tone, audience, length, platform }, ctx) => {
    ctx.log(`✍️ Content: ${type} about "${(topic as string).slice(0, 40)}"`);

    // Structure the content request for the agent
    return {
      contentType: type,
      topic,
      tone: tone || 'professional',
      audience: audience || 'general',
      length: length || 'medium',
      platform: platform || undefined,
      instruction: `Create ${type} content about "${topic}". Tone: ${tone || 'professional'}. Audience: ${audience || 'general'}. Length: ${length || 'medium'}.`,
      format: getContentFormat(type as string),
    };
  },
});

function getContentFormat(type: string): string {
  switch (type) {
    case 'blog': return 'Title, introduction (hook), 3-5 sections with headers, conclusion with CTA';
    case 'social': return 'Hook line, value/insight, call-to-action. Keep platform character limits in mind.';
    case 'newsletter': return 'Subject line, greeting, 2-3 sections, CTA, sign-off';
    case 'presentation': return 'Title slide, agenda, key points (one per slide), summary, Q&A';
    case 'product': return 'Headline, key benefits (3-5), features, social proof angle, CTA';
    case 'email-campaign': return 'Subject line (A/B options), preview text, body, CTA button text';
    case 'thread': return 'Hook tweet, 5-8 numbered tweets building the narrative, closing tweet with CTA';
    case 'script': return 'Intro/hook, main content with timestamps, outro/CTA';
    default: return 'Structured content with clear sections';
  }
}

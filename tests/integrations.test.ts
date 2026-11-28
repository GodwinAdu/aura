/**
 * What Aura can use: integrations with placeholder keys are left out, Google features are asked
 * for one at a time, and search and news work with just an OpenAI key.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { availableTools, isRealValue, notConnectedNote } from '../lib/integrations';
import { grantedFeatures, missingGoogleFeature } from '../lib/google';

const originalEnv = { ...process.env };
afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
});

describe('integrations', () => {
  it('tells real keys from the placeholders in .env.example', () => {
    for (const placeholder of ['', 'your-github-token', 'xoxb-your-slack-bot-token', '<token>', 'xxx', 'changeme', 'sk-...']) {
      expect(isRealValue(placeholder), placeholder).toBe(false);
    }
    for (const real of ['ghp_9f8a7b6c5d4e3f2a1b0c', 'aura@example.com', 'sandbox', '+233201234567']) {
      expect(isRealValue(real), real).toBe(true);
    }
  });

  it('leaves out the tools of integrations that are not configured, and says which', () => {
    process.env.GITHUB_TOKEN = 'your-github-token';
    process.env.NOTION_TOKEN = 'secret_realLookingNotionToken123';
    const tools = ['save-note', 'github', 'notion', 'news'];
    expect(availableTools(tools)).toEqual(['save-note', 'notion', 'news']);
    expect(notConnectedNote(tools)).toMatch(/^NOT CONNECTED: GitHub\./);
    expect(notConnectedNote(['save-note'])).toBe('');
  });
});

describe('Google features', () => {
  const base = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events';

  it('knows which extra features Google allowed, and explains how to allow the others', () => {
    const tokens = { access_token: 't', scope: `${base} https://www.googleapis.com/auth/tasks` };
    expect(grantedFeatures(tokens)).toEqual(['tasks']);
    expect(missingGoogleFeature(tokens, 'tasks')).toBeNull();
    expect(missingGoogleFeature(tokens, 'drive')).toMatchObject({ action_needed: 'allow_google_feature', allowUrl: '/api/auth/google?add=drive' });
  });

  it('asks Google only for the features being added, keeping what was allowed before', async () => {
    process.env.GOOGLE_CLIENT_ID = 'client-id';
    const { GET } = await import('../app/api/auth/google/route');
    const res = await GET(new NextRequest('http://localhost:3000/api/auth/google?add=contacts,bogus'));
    const url = new URL(res.headers.get('location')!);
    const scopes = url.searchParams.get('scope')!.split(' ');
    expect(scopes).toContain('https://www.googleapis.com/auth/contacts');
    expect(scopes).not.toContain('https://www.googleapis.com/auth/drive');
    expect(scopes.some(s => s.includes('bogus'))).toBe(false);
    expect(url.searchParams.get('include_granted_scopes')).toBe('true');
  });
});

describe('search and news with only an OpenAI key', () => {
  const openAi = (text: string) => vi.fn(async (url: string) => {
    if (!String(url).includes('api.openai.com')) return new Response('unused', { status: 500 });
    return Response.json({
      output: [{ type: 'web_search_call' }, { type: 'message', content: [{ type: 'output_text', text, annotations: [{ type: 'url_citation', title: 'Source', url: 'https://example.org/a?utm_source=openai' }] }] }],
    });
  });

  it('web-search uses OpenAI when the Tavily key is a placeholder', async () => {
    vi.stubGlobal('fetch', openAi('The cedi is at 11.66 per dollar.'));
    const tool = (await import('../agents/tools/web-search')).default as any;
    const result = await tool.execute({ query: 'cedi rate' }, { env: { TAVILY_API_KEY: 'your-tavily-api-key', OPENAI_API_KEY: 'sk-real-looking-key-123' }, log: () => {} });
    expect(result).toEqual({ answer: 'The cedi is at 11.66 per dollar.', results: [{ title: 'Source', url: 'https://example.org/a', content: '' }] });
  });

  it('news uses OpenAI when there is no GNews key', async () => {
    vi.stubGlobal('fetch', openAi('1. Nov 5: Big story (Source)'));
    const tool = (await import('../agents/tools/news')).default as any;
    const result = await tool.execute({ query: 'Ghana' }, { env: { OPENAI_API_KEY: 'sk-real-looking-key-123' }, log: () => {} });
    expect(result).toMatchObject({ summary: '1. Nov 5: Big story (Source)', articles: [{ title: 'Source', url: 'https://example.org/a' }] });
  });
});

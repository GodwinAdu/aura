/**
 * Entity Extractor Tool
 * 
 * Extract structured entities from text — dates, people, places, organizations,
 * contact info, amounts, etc.
 */

import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'entity-extractor',
  description: `Extract structured entities from text — dates, times, people, places, organizations, emails, phone numbers, amounts, and URLs.`,
  parameters: {
    text: {
      type: 'string',
      description: 'Text to extract entities from',
      required: true,
    },
    types: {
      type: 'string',
      description: 'Comma-separated entity types to extract: "all", "dates", "people", "places", "orgs", "emails", "phones", "amounts", "urls" (default: "all")',
      required: false,
    },
  },
  execute: async ({ text, types }, ctx) => {
    ctx.log(`🔍 Extracting entities from text`);

    if (!text) return { error: 'text is required' };

    const inputText = text as string;
    const requestedTypes = (types as string || 'all').toLowerCase().split(',').map(t => t.trim());
    const extractAll = requestedTypes.includes('all');

    const entities: Record<string, any[]> = {};

    // ─── DATE EXTRACTION ───────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('dates')) {
      const datePatterns = [
        // Relative dates
        /\b(today|tomorrow|yesterday)\b/gi,
        /\b(next|this|last)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|year)\b/gi,
        /\b(in\s+)?(\d+)\s+(days?|weeks?|months?|years?)\s*(from now|ago|later)?\b/gi,
        // Specific dates
        /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/g, // 1/15/2025, 01-15-2025
        /\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/g, // 2025-01-15
        /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/gi,
        /\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)(?:,?\s*(\d{4}))?\b/gi,
      ];

      const dates: string[] = [];
      for (const pattern of datePatterns) {
        const matches = inputText.match(pattern);
        if (matches) dates.push(...matches);
      }
      if (dates.length > 0) entities.dates = [...new Set(dates)];
    }

    // ─── TIME EXTRACTION ───────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('times')) {
      const timePatterns = [
        /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm|AM|PM)?\b/g, // 3:30pm, 14:30
        /\b(\d{1,2})\s*(am|pm|AM|PM)\b/g, // 3pm
        /\b(noon|midnight|morning|afternoon|evening|night)\b/gi,
        /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|o'clock)?\b/gi,
      ];

      const times: string[] = [];
      for (const pattern of timePatterns) {
        const matches = inputText.match(pattern);
        if (matches) times.push(...matches);
      }
      if (times.length > 0) entities.times = [...new Set(times)];
    }

    // ─── EMAIL EXTRACTION ──────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('emails')) {
      const emailPattern = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
      const emails = inputText.match(emailPattern);
      if (emails) entities.emails = [...new Set(emails)];
    }

    // ─── PHONE NUMBER EXTRACTION ───────────────────────────────────────
    if (extractAll || requestedTypes.includes('phones')) {
      const phonePatterns = [
        /\+?\d{1,4}[\s-]?\(?\d{1,4}\)?[\s-]?\d{1,4}[\s-]?\d{1,9}/g,
        /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g,
        /\(\d{3}\)\s?\d{3}[-.\s]?\d{4}/g,
      ];

      const phones: string[] = [];
      for (const pattern of phonePatterns) {
        const matches = inputText.match(pattern);
        if (matches) phones.push(...matches.filter(p => p.replace(/\D/g, '').length >= 10));
      }
      if (phones.length > 0) entities.phones = [...new Set(phones)];
    }

    // ─── URL EXTRACTION ────────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('urls')) {
      const urlPattern = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;
      const urls = inputText.match(urlPattern);
      if (urls) entities.urls = [...new Set(urls)];
    }

    // ─── MONEY/AMOUNT EXTRACTION ───────────────────────────────────────
    if (extractAll || requestedTypes.includes('amounts')) {
      const amountPatterns = [
        /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g, // $1,234.56
        /\d{1,3}(?:,\d{3})*(?:\.\d{2})?\s*(?:dollars?|USD|usd)/gi,
        /£\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g,
        /€\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g,
        /\d{1,3}(?:,\d{3})*(?:\.\d{2})?\s*(?:GHS|cedis?)/gi,
        /\d+(?:\.\d+)?\s*%/g, // Percentages
      ];

      const amounts: string[] = [];
      for (const pattern of amountPatterns) {
        const matches = inputText.match(pattern);
        if (matches) amounts.push(...matches);
      }
      if (amounts.length > 0) entities.amounts = [...new Set(amounts)];
    }

    // ─── PEOPLE (Names) ────────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('people')) {
      // Common patterns for names (this is simplified - production would use NLP)
      const namePatterns = [
        /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/g,
        /\b[A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b/g, // First Last or First Middle Last
      ];

      const people: string[] = [];
      for (const pattern of namePatterns) {
        const matches = inputText.match(pattern);
        if (matches) {
          // Filter out common false positives
          const filtered = matches.filter(name => {
            const lower = name.toLowerCase();
            return !['the meeting', 'the project', 'the team', 'google calendar', 'new york', 'los angeles', 'san francisco'].includes(lower);
          });
          people.push(...filtered);
        }
      }
      if (people.length > 0) entities.people = [...new Set(people)];
    }

    // ─── PLACES ────────────────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('places')) {
      const placePatterns = [
        // Addresses
        /\d+\s+[A-Za-z]+\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct)\b[^,]*,?\s*[A-Za-z\s]+,?\s*[A-Z]{2}\s*\d{5}/gi,
        // Cities (simplified)
        /\b(?:New York|Los Angeles|Chicago|Houston|Phoenix|San Francisco|Seattle|Boston|Miami|Denver|Austin|Portland|Atlanta)\b/gi,
        // Countries
        /\b(?:United States|USA|UK|United Kingdom|Canada|Australia|Germany|France|Japan|China|India|Brazil|Ghana|Nigeria)\b/gi,
      ];

      const places: string[] = [];
      for (const pattern of placePatterns) {
        const matches = inputText.match(pattern);
        if (matches) places.push(...matches);
      }
      if (places.length > 0) entities.places = [...new Set(places)];
    }

    // ─── ORGANIZATIONS ─────────────────────────────────────────────────
    if (extractAll || requestedTypes.includes('orgs')) {
      const orgPatterns = [
        /\b[A-Z][A-Za-z]*(?:\s+[A-Z][A-Za-z]*)*\s+(?:Inc\.|Corp\.|LLC|Ltd\.|Company|Co\.|Corporation|Group|Foundation|Institute|University|Hospital|Bank)\b/g,
        /\b(?:Google|Apple|Microsoft|Amazon|Meta|Facebook|Twitter|LinkedIn|Netflix|Uber|Spotify|Airbnb|Tesla|OpenAI)\b/gi,
      ];

      const orgs: string[] = [];
      for (const pattern of orgPatterns) {
        const matches = inputText.match(pattern);
        if (matches) orgs.push(...matches);
      }
      if (orgs.length > 0) entities.organizations = [...new Set(orgs)];
    }

    // ─── HASHTAGS & MENTIONS ───────────────────────────────────────────
    const hashtags = inputText.match(/#\w+/g);
    if (hashtags) entities.hashtags = [...new Set(hashtags)];

    const mentions = inputText.match(/@\w+/g);
    if (mentions) entities.mentions = [...new Set(mentions)];

    // Count total entities
    const totalCount = Object.values(entities).reduce((sum, arr) => sum + arr.length, 0);

    return {
      entities,
      totalCount,
      types: Object.keys(entities),
      textLength: inputText.length,
    };
  },
});

import { defineTool } from '@kernova/framework';
import { storageGet, storageSet } from '../../lib/storage';

interface LifeEvent {
  type: 'email' | 'calendar' | 'habit' | 'mood' | 'goal' | 'expense' | 'note' | 'conversation';
  timestamp: string;
  summary: string;
  entities: string[]; // people, projects, topics mentioned
  sentiment?: 'positive' | 'neutral' | 'negative';
  importance: 'high' | 'medium' | 'low';
  data?: Record<string, any>;
}

interface Pattern {
  id: string;
  type: string;
  description: string;
  confidence: number;
  lastSeen: string;
  occurrences: number;
}

interface Insight {
  type: string;
  description: string;
  relevance: 'immediate' | 'today' | 'this_week' | 'general';
  context: string[];
}

const EVENTS_KEY = 'life_intelligence_events';
const PATTERNS_KEY = 'life_intelligence_patterns';

export default defineTool({
  name: 'life-intelligence',
  description: `Cross-context intelligence system that connects information across email, calendar, habits, mood, goals, and conversations to surface insights and relevant context. Use this to find connections, patterns, and timely information.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "recordEvent" (log a life event), "findContext" (find relevant context for a topic/person/time), "detectPatterns" (analyze for patterns), "getInsights" (get current relevant insights), "findConnections" (find connections between entities)',
      required: true,
    },
    eventType: {
      type: 'string',
      description: 'For recordEvent: type of event (email, calendar, habit, mood, goal, expense, note, conversation)',
      required: false,
    },
    summary: {
      type: 'string',
      description: 'For recordEvent: brief summary of the event',
      required: false,
    },
    entities: {
      type: 'string',
      description: 'Comma-separated list of people, projects, or topics mentioned',
      required: false,
    },
    importance: {
      type: 'string',
      description: 'Importance level: high, medium, low',
      required: false,
    },
    query: {
      type: 'string',
      description: 'For findContext/findConnections: what to find context for (person name, topic, project)',
      required: false,
    },
    timeframe: {
      type: 'string',
      description: 'Timeframe to analyze: "today", "week", "month", "all"',
      required: false,
    },
  },
  execute: async ({ action, eventType, summary, entities, importance, query, timeframe }, ctx) => {
    ctx.log(`🧠 Life Intelligence: ${action}`);
    
    const events = await storageGet<LifeEvent[]>(EVENTS_KEY) ?? [];
    const patterns = await storageGet<Pattern[]>(PATTERNS_KEY) ?? [];
    
    switch (action) {
      case 'recordEvent': {
        if (!eventType || !summary) {
          return { error: 'eventType and summary required for recordEvent' };
        }
        
        const entityList = entities ? (entities as string).split(',').map(e => e.trim().toLowerCase()) : [];
        
        const newEvent: LifeEvent = {
          type: eventType as LifeEvent['type'],
          timestamp: new Date().toISOString(),
          summary: summary as string,
          entities: entityList,
          importance: (importance as LifeEvent['importance']) || 'medium',
        };
        
        // Keep last 500 events
        const updatedEvents = [newEvent, ...events].slice(0, 500);
        await storageSet(EVENTS_KEY, updatedEvents);
        
        return { recorded: true, eventCount: updatedEvents.length };
      }
      
      case 'findContext': {
        if (!query) return { error: 'query required for findContext' };
        
        const queryLower = (query as string).toLowerCase();
        const tf = (timeframe as string) || 'week';
        const cutoff = getCutoffDate(tf);
        
        // Find events mentioning the query
        const relevantEvents = events
          .filter(e => new Date(e.timestamp) > cutoff)
          .filter(e => 
            e.summary.toLowerCase().includes(queryLower) ||
            e.entities.some(ent => ent.includes(queryLower) || queryLower.includes(ent))
          )
          .slice(0, 20);
        
        // Group by type
        const byType: Record<string, LifeEvent[]> = {};
        for (const event of relevantEvents) {
          if (!byType[event.type]) byType[event.type] = [];
          byType[event.type].push(event);
        }
        
        // Find related entities (people/topics often mentioned together)
        const relatedEntities = new Map<string, number>();
        for (const event of relevantEvents) {
          for (const ent of event.entities) {
            if (ent !== queryLower) {
              relatedEntities.set(ent, (relatedEntities.get(ent) || 0) + 1);
            }
          }
        }
        const topRelated = [...relatedEntities.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([entity]) => entity);
        
        return {
          query,
          timeframe: tf,
          eventCount: relevantEvents.length,
          byType: Object.fromEntries(
            Object.entries(byType).map(([type, evts]) => [
              type,
              evts.map(e => ({ summary: e.summary, timestamp: e.timestamp, importance: e.importance }))
            ])
          ),
          relatedEntities: topRelated,
          summary: relevantEvents.length > 0
            ? `Found ${relevantEvents.length} events related to "${query}" in the last ${tf}.`
            : `No recent events found for "${query}".`
        };
      }
      
      case 'detectPatterns': {
        const tf = (timeframe as string) || 'month';
        const cutoff = getCutoffDate(tf);
        const recentEvents = events.filter(e => new Date(e.timestamp) > cutoff);
        
        const detectedPatterns: Pattern[] = [];
        
        // Pattern 1: Recurring entities (people/topics)
        const entityFrequency = new Map<string, number>();
        for (const event of recentEvents) {
          for (const ent of event.entities) {
            entityFrequency.set(ent, (entityFrequency.get(ent) || 0) + 1);
          }
        }
        const frequentEntities = [...entityFrequency.entries()]
          .filter(([, count]) => count >= 3)
          .sort((a, b) => b[1] - a[1]);
        
        for (const [entity, count] of frequentEntities.slice(0, 5)) {
          detectedPatterns.push({
            id: `frequent_${entity}`,
            type: 'frequent_entity',
            description: `"${entity}" appears frequently (${count} times in ${tf})`,
            confidence: Math.min(count / 10, 1),
            lastSeen: new Date().toISOString(),
            occurrences: count,
          });
        }
        
        // Pattern 2: Time-based patterns (e.g., mood after certain events)
        const moodEvents = recentEvents.filter(e => e.type === 'mood');
        const calendarEvents = recentEvents.filter(e => e.type === 'calendar');
        
        // Pattern 3: Co-occurrence (entities that appear together)
        const coOccurrence = new Map<string, number>();
        for (const event of recentEvents) {
          const ents = event.entities;
          for (let i = 0; i < ents.length; i++) {
            for (let j = i + 1; j < ents.length; j++) {
              const pair = [ents[i], ents[j]].sort().join('|');
              coOccurrence.set(pair, (coOccurrence.get(pair) || 0) + 1);
            }
          }
        }
        
        const frequentPairs = [...coOccurrence.entries()]
          .filter(([, count]) => count >= 2)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3);
        
        for (const [pair, count] of frequentPairs) {
          const [e1, e2] = pair.split('|');
          detectedPatterns.push({
            id: `cooccur_${pair}`,
            type: 'co_occurrence',
            description: `"${e1}" and "${e2}" often appear together (${count} times)`,
            confidence: Math.min(count / 5, 1),
            lastSeen: new Date().toISOString(),
            occurrences: count,
          });
        }
        
        // Save patterns
        await storageSet(PATTERNS_KEY, detectedPatterns);
        
        return {
          timeframe: tf,
          eventsAnalyzed: recentEvents.length,
          patterns: detectedPatterns,
          summary: detectedPatterns.length > 0
            ? `Detected ${detectedPatterns.length} patterns in the last ${tf}.`
            : 'No significant patterns detected yet. More data needed.'
        };
      }
      
      case 'getInsights': {
        const now = new Date();
        const todayEvents = events.filter(e => {
          const eventDate = new Date(e.timestamp);
          return eventDate.toDateString() === now.toDateString();
        });
        
        const insights: Insight[] = [];
        
        // Insight 1: High-importance events today
        const highImportance = todayEvents.filter(e => e.importance === 'high');
        if (highImportance.length > 0) {
          insights.push({
            type: 'priority',
            description: `${highImportance.length} high-priority item(s) today`,
            relevance: 'immediate',
            context: highImportance.map(e => e.summary),
          });
        }
        
        // Insight 2: Patterns relevant to today
        const relevantPatterns = patterns.filter(p => p.confidence > 0.5);
        for (const pattern of relevantPatterns.slice(0, 2)) {
          insights.push({
            type: 'pattern',
            description: pattern.description,
            relevance: 'general',
            context: [pattern.type],
          });
        }
        
        // Insight 3: Recent high-frequency topics
        const recentEntities = new Map<string, number>();
        const last3Days = events.filter(e => 
          new Date(e.timestamp) > new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000)
        );
        for (const event of last3Days) {
          for (const ent of event.entities) {
            recentEntities.set(ent, (recentEntities.get(ent) || 0) + 1);
          }
        }
        
        const trending = [...recentEntities.entries()]
          .filter(([, count]) => count >= 3)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3);
        
        if (trending.length > 0) {
          insights.push({
            type: 'trending',
            description: `Active topics: ${trending.map(([e]) => e).join(', ')}`,
            relevance: 'this_week',
            context: trending.map(([e, c]) => `${e} (${c} mentions)`),
          });
        }
        
        return {
          insights,
          todayEventCount: todayEvents.length,
          totalEvents: events.length,
          activePatterns: patterns.length,
        };
      }
      
      case 'findConnections': {
        if (!query) return { error: 'query required for findConnections' };
        
        const queryLower = (query as string).toLowerCase();
        
        // Find all events with this entity
        const directEvents = events.filter(e => 
          e.entities.some(ent => ent.includes(queryLower) || queryLower.includes(ent))
        );
        
        // Find connected entities
        const connections = new Map<string, { count: number; contexts: string[] }>();
        for (const event of directEvents) {
          for (const ent of event.entities) {
            if (ent !== queryLower && !ent.includes(queryLower)) {
              const existing = connections.get(ent) || { count: 0, contexts: [] };
              existing.count++;
              if (existing.contexts.length < 3) {
                existing.contexts.push(event.summary);
              }
              connections.set(ent, existing);
            }
          }
        }
        
        const sortedConnections = [...connections.entries()]
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 10)
          .map(([entity, data]) => ({
            entity,
            connectionStrength: data.count,
            contexts: data.contexts,
          }));
        
        return {
          query,
          directEventCount: directEvents.length,
          connections: sortedConnections,
          summary: sortedConnections.length > 0
            ? `"${query}" is connected to ${sortedConnections.length} other entities.`
            : `No connections found for "${query}" yet.`
        };
      }
      
      default:
        return { error: `Unknown action: ${action}` };
    }
  },
});

function getCutoffDate(timeframe: string): Date {
  const now = new Date();
  switch (timeframe) {
    case 'today':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    case 'week':
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    case 'month':
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    default:
      return new Date(0);
  }
}

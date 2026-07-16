import { defineTool } from '@kernova/framework';

/**
 * Temporal Intelligence — Understands time patterns in the user's life.
 *
 * Tracks and analyzes temporal data to detect:
 * - When user is most productive (time of day, day of week)
 * - Energy patterns (high/low periods)
 * - Habit consistency (which days/times they stick to habits)
 * - Schedule density (overloaded vs light days)
 * - Recurring patterns (every Monday is heavy, Fridays are light)
 *
 * Uses this data to:
 * - Suggest optimal times for different activities
 * - Warn about overloading
 * - Predict energy dips before they happen
 * - Recommend schedule adjustments
 */
export default defineTool({
  name: 'temporal-intelligence',
  description: `Analyze time-based patterns in the user's life. Detects productivity rhythms, energy cycles, habit consistency, and schedule patterns to provide intelligent temporal suggestions.

Actions:
- "logMoment" — Log a timestamped data point (mood, energy, productivity, activity)
- "analyzeDay" — Analyze patterns for a specific day of the week
- "bestTimeFor" — Find the optimal time for an activity based on historical patterns
- "overloadCheck" — Check if a day/week is overloaded compared to norms
- "rhythmReport" — Full temporal analysis: when user is at their best/worst
- "predict" — Predict what the user likely needs right now based on time patterns`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "logMoment", "analyzeDay", "bestTimeFor", "overloadCheck", "rhythmReport", "predict"',
      required: true,
    },
    dataType: {
      type: 'string',
      description: 'Type of data: "energy", "mood", "productivity", "focus", "exercise", "sleep"',
      required: false,
    },
    value: {
      type: 'string',
      description: 'Value to log (1-10 scale, or descriptive: "high", "low", "medium")',
      required: false,
    },
    activity: {
      type: 'string',
      description: 'Activity to find best time for (e.g., "deep work", "exercise", "meetings", "creative writing")',
      required: false,
    },
    day: {
      type: 'string',
      description: 'Day to analyze: "monday", "tuesday", etc. or "today", "tomorrow"',
      required: false,
    },
    timeRange: {
      type: 'string',
      description: 'Time range to analyze: "morning", "afternoon", "evening", "week", "month"',
      required: false,
    },
  },
  execute: async ({ action, dataType, value, activity, day, timeRange }, ctx) => {
    ctx.log(`⏰ Temporal: ${action} ${dataType || activity || day || ''}`);

    const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';
    const now = new Date();
    const currentHour = now.getHours();
    const currentDay = now.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

    // Helper: store temporal data point
    const storeDataPoint = async (type: string, val: string, metadata: Record<string, any> = {}) => {
      try {
        await fetch(`${backendUrl}/memory`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: `[TEMPORAL] ${type}: ${val} at ${now.toLocaleTimeString()} on ${currentDay}`,
            tags: ['temporal', type, currentDay, getTimeOfDay(currentHour)],
            namespace: 'temporal',
            metadata: {
              type,
              value: val,
              hour: currentHour,
              day: currentDay,
              timestamp: now.toISOString(),
              ...metadata,
            },
          }),
        });
      } catch {}
    };

    // Helper: search temporal data
    const searchTemporal = async (query: string, limit = 20): Promise<any[]> => {
      try {
        const res = await fetch(`${backendUrl}/memory/search?q=${encodeURIComponent(`temporal ${query}`)}&limit=${limit}`);
        if (res.ok) {
          const data = await res.json() as any;
          return (data.entries || []).filter((e: any) => e.tags?.includes('temporal'));
        }
      } catch {}
      return [];
    };

    switch (action) {
      case 'logMoment': {
        if (!dataType || !value) return { error: 'dataType and value required for logMoment' };
        await storeDataPoint(dataType as string, value as string);
        return {
          logged: true,
          type: dataType,
          value,
          time: now.toLocaleTimeString(),
          day: currentDay,
          message: `✅ Logged ${dataType}: ${value} (${getTimeOfDay(currentHour)}, ${currentDay})`,
        };
      }

      case 'analyzeDay': {
        const targetDay = (day as string) || currentDay;
        const dayData = await searchTemporal(targetDay);

        // Parse data points
        const energyPoints = dayData.filter((d: any) => d.metadata?.type === 'energy' || d.content?.includes('energy'));
        const productivityPoints = dayData.filter((d: any) => d.metadata?.type === 'productivity' || d.content?.includes('productivity'));
        const moodPoints = dayData.filter((d: any) => d.metadata?.type === 'mood' || d.content?.includes('mood'));

        return {
          day: targetDay,
          dataPoints: dayData.length,
          energy: {
            count: energyPoints.length,
            entries: energyPoints.slice(0, 5).map((e: any) => e.content),
          },
          productivity: {
            count: productivityPoints.length,
            entries: productivityPoints.slice(0, 5).map((e: any) => e.content),
          },
          mood: {
            count: moodPoints.length,
            entries: moodPoints.slice(0, 5).map((e: any) => e.content),
          },
          instruction: `Analyze the patterns for ${targetDay}. What are the user's typical energy levels, productivity peaks, and mood throughout the day? Suggest optimizations.`,
        };
      }

      case 'bestTimeFor': {
        if (!activity) return { error: 'activity is required for bestTimeFor' };

        // Search for historical data about this activity and when it was successful
        const activityData = await searchTemporal(activity as string);
        const energyData = await searchTemporal('energy high productive');

        // Determine activity category and suggest based on general patterns
        const activityType = categorizeActivity(activity as string);

        return {
          activity,
          activityType,
          historicalData: activityData.slice(0, 5).map((e: any) => e.content),
          energyPeaks: energyData.slice(0, 5).map((e: any) => e.content),
          suggestion: getSuggestedTime(activityType, currentHour),
          instruction: `Based on the user's patterns, recommend the BEST time for "${activity}". Consider: energy levels, existing schedule, habit data. If not enough data, use general knowledge about human chronobiology but note that you're making an assumption and ask the user to log more data.`,
        };
      }

      case 'overloadCheck': {
        const targetDay = (day as string) || currentDay;
        const targetRange = (timeRange as string) || 'day';

        // Check schedule density
        const scheduleData = await searchTemporal(`meeting schedule busy ${targetDay}`);
        const stressData = await searchTemporal('stress overwhelm tired busy');

        return {
          day: targetDay,
          range: targetRange,
          scheduleDensity: scheduleData.length,
          stressIndicators: stressData.slice(0, 5).map((e: any) => e.content),
          currentHour,
          remainingHours: 24 - currentHour,
          instruction: `Check if ${targetDay} (${targetRange}) is overloaded. Consider: number of meetings, pending tasks, recent stress indicators. Compare to the user's typical comfortable load. Warn if overloaded and suggest what to move/delegate.`,
        };
      }

      case 'rhythmReport': {
        // Comprehensive temporal analysis
        const [morningData, afternoonData, eveningData, weekData] = await Promise.all([
          searchTemporal('morning energy productivity'),
          searchTemporal('afternoon energy productivity'),
          searchTemporal('evening energy mood'),
          searchTemporal('week pattern routine'),
        ]);

        return {
          report: {
            morning: morningData.slice(0, 5).map((e: any) => e.content),
            afternoon: afternoonData.slice(0, 5).map((e: any) => e.content),
            evening: eveningData.slice(0, 5).map((e: any) => e.content),
            weekPatterns: weekData.slice(0, 5).map((e: any) => e.content),
          },
          currentTime: {
            hour: currentHour,
            timeOfDay: getTimeOfDay(currentHour),
            day: currentDay,
          },
          instruction: `Create a comprehensive rhythm report. Identify: peak productivity hours, energy dips, best days for different activities, recovery needs. Format as an actionable schedule recommendation.`,
        };
      }

      case 'predict': {
        // Based on current time + day + patterns, predict what user needs
        const timeOfDay = getTimeOfDay(currentHour);
        const relevantData = await searchTemporal(`${currentDay} ${timeOfDay}`);

        return {
          currentTime: now.toLocaleTimeString(),
          currentDay,
          timeOfDay,
          hour: currentHour,
          relevantPatterns: relevantData.slice(0, 8).map((e: any) => e.content),
          instruction: `Based on the current time (${now.toLocaleTimeString()}, ${currentDay}, ${timeOfDay}) and the user's historical patterns, PREDICT what the user likely needs right now. Should they take a break? Start deep work? Exercise? Eat? Wind down? Be specific and reference patterns.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: logMoment, analyzeDay, bestTimeFor, overloadCheck, rhythmReport, predict` };
    }
  },
});

// ─── Helper Functions ─────────────────────────────────────────────────────

function getTimeOfDay(hour: number): string {
  if (hour < 6) return 'early-morning';
  if (hour < 9) return 'morning';
  if (hour < 12) return 'late-morning';
  if (hour < 14) return 'afternoon';
  if (hour < 17) return 'late-afternoon';
  if (hour < 20) return 'evening';
  return 'night';
}

function categorizeActivity(activity: string): string {
  const lower = activity.toLowerCase();
  if (lower.includes('deep work') || lower.includes('coding') || lower.includes('writing') || lower.includes('design')) return 'creative-focus';
  if (lower.includes('exercise') || lower.includes('workout') || lower.includes('run') || lower.includes('gym')) return 'physical';
  if (lower.includes('meeting') || lower.includes('call') || lower.includes('presentation')) return 'social-performance';
  if (lower.includes('reading') || lower.includes('study') || lower.includes('learn')) return 'learning';
  if (lower.includes('admin') || lower.includes('email') || lower.includes('organize')) return 'admin';
  if (lower.includes('creative') || lower.includes('brainstorm') || lower.includes('ideate')) return 'creative-open';
  return 'general';
}

function getSuggestedTime(activityType: string, currentHour: number): string {
  // General chronobiology-based suggestions (customizable per user once data is collected)
  switch (activityType) {
    case 'creative-focus': return 'Morning (8-11am) — cortisol peaks support focused analytical work';
    case 'physical': return 'Late afternoon (4-6pm) — body temperature peaks, reducing injury risk';
    case 'social-performance': return 'Mid-morning (10am-12pm) — alertness high, social energy available';
    case 'learning': return 'Morning (9-11am) or evening (7-9pm) — memory consolidation is best';
    case 'admin': return 'Post-lunch (1-3pm) — lower cognitive demand matches the natural dip';
    case 'creative-open': return 'Evening or when slightly tired — reduced inhibition helps creativity';
    default: return 'Depends on your personal energy patterns — log more data for personalized suggestions';
  }
}

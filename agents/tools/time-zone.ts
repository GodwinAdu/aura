import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'time-zone',
  description: 'Get current time in any timezone or convert between timezones. Useful for scheduling across time zones.',
  parameters: {
    location: {
      type: 'string',
      description: 'City or timezone (e.g., "Tokyo", "London", "America/New_York", "PST")',
      required: false,
    },
    convert: {
      type: 'string',
      description: 'Convert a time: "3pm EST to Tokyo" format',
      required: false,
    },
  },
  execute: async ({ location, convert }, ctx) => {
    ctx.log(`🕐 Time: ${location || convert || 'current'}`);

    // Timezone mapping for common cities
    const tzMap: Record<string, string> = {
      'new york': 'America/New_York', 'nyc': 'America/New_York',
      'los angeles': 'America/Los_Angeles', 'la': 'America/Los_Angeles',
      'chicago': 'America/Chicago',
      'london': 'Europe/London',
      'paris': 'Europe/Paris',
      'berlin': 'Europe/Berlin',
      'tokyo': 'Asia/Tokyo',
      'sydney': 'Australia/Sydney',
      'dubai': 'Asia/Dubai',
      'singapore': 'Asia/Singapore',
      'mumbai': 'Asia/Kolkata', 'india': 'Asia/Kolkata',
      'beijing': 'Asia/Shanghai', 'china': 'Asia/Shanghai',
      'accra': 'Africa/Accra', 'ghana': 'Africa/Accra',
      'lagos': 'Africa/Lagos', 'nigeria': 'Africa/Lagos',
      'nairobi': 'Africa/Nairobi', 'kenya': 'Africa/Nairobi',
    };

    if (location) {
      const tz = tzMap[(location as string).toLowerCase()] || location;
      try {
        const time = new Date().toLocaleString('en-US', {
          timeZone: tz as string,
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZoneName: 'short',
        });
        return { location, timezone: tz, currentTime: time };
      } catch {
        return { error: `Unknown timezone: "${location}". Try a city name like "Tokyo" or "London".` };
      }
    }

    // Default: show user's local time
    return {
      local: new Date().toISOString(),
      utc: new Date().toUTCString(),
      note: 'Showing server time. Specify a city for other timezones.',
    };
  },
});

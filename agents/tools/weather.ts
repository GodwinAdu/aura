import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'weather',
  description: 'Get current weather and forecast for any location. Use when the user asks about weather, or when planning outdoor activities.',
  parameters: {
    location: {
      type: 'string',
      description: 'City name or coordinates (e.g., "London", "New York", "Tokyo")',
      required: true,
    },
    days: {
      type: 'number',
      description: 'Number of forecast days (1-7, default: 1 for today)',
      required: false,
    },
  },
  execute: async ({ location, days }, ctx) => {
    ctx.log(`🌤️ Weather for: ${location}`);

    // Open-Meteo API — free, no key needed
    try {
      // First, geocode the location
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location as string)}&count=1`,
        { signal: AbortSignal.timeout(5000) }
      );

      if (!geoRes.ok) return { error: 'Failed to find location' };
      const geoData = await geoRes.json() as any;

      if (!geoData.results?.[0]) {
        return { error: `Location "${location}" not found. Try a different city name.` };
      }

      const { latitude, longitude, name, country } = geoData.results[0];

      // Get weather
      const forecastDays = Math.min(Math.max(days as number || 1, 1), 7);
      const weatherRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=auto&forecast_days=${forecastDays}`,
        { signal: AbortSignal.timeout(5000) }
      );

      if (!weatherRes.ok) return { error: 'Weather API unavailable' };
      const weatherData = await weatherRes.json() as any;

      const weatherCodes: Record<number, string> = {
        0: 'Clear sky ☀️', 1: 'Mainly clear 🌤️', 2: 'Partly cloudy ⛅', 3: 'Overcast ☁️',
        45: 'Foggy 🌫️', 48: 'Fog 🌫️', 51: 'Light drizzle 🌦️', 53: 'Drizzle 🌦️',
        55: 'Heavy drizzle 🌧️', 61: 'Light rain 🌧️', 63: 'Rain 🌧️', 65: 'Heavy rain 🌧️',
        71: 'Light snow ❄️', 73: 'Snow ❄️', 75: 'Heavy snow ❄️', 80: 'Rain showers 🌦️',
        95: 'Thunderstorm ⛈️', 96: 'Thunderstorm with hail ⛈️',
      };

      const current = weatherData.current;
      const daily = weatherData.daily;

      return {
        location: `${name}, ${country}`,
        current: {
          temperature: `${current.temperature_2m}°C`,
          humidity: `${current.relative_humidity_2m}%`,
          wind: `${current.wind_speed_10m} km/h`,
          condition: weatherCodes[current.weather_code] || 'Unknown',
        },
        forecast: daily.time.map((date: string, i: number) => ({
          date,
          high: `${daily.temperature_2m_max[i]}°C`,
          low: `${daily.temperature_2m_min[i]}°C`,
          precipitation: `${daily.precipitation_sum[i]}mm`,
          condition: weatherCodes[daily.weather_code[i]] || 'Unknown',
        })),
      };
    } catch (err: any) {
      return { error: `Weather lookup failed: ${err.message}` };
    }
  },
});

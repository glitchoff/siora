import { tool } from 'ai'
import { z } from 'zod'

export const weatherTool = tool({
  description:
    'Get current weather (temperature, wind, conditions) for any location via Open-Meteo.',
  inputSchema: z.object({
    latitude: z.number().describe('Latitude (e.g. 40.7128)'),
    longitude: z.number().describe('Longitude (e.g. -74.006)'),
    location: z
      .string()
      .describe("Human-readable place name for display (e.g. 'New York'). Always provide it."),
  }),
  execute: async ({ latitude, longitude, location }) => {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`
    const res = await fetch(url)
    if (!res.ok) return { error: `Weather request failed (${res.status})` }
    const data = (await res.json()) as any
    const cw = data?.current_weather
    if (!cw) return { error: 'No current weather data available' }
    return {
      location:
        location ??
        (typeof data.latitude === 'number' && typeof data.longitude === 'number'
          ? `${data.latitude.toFixed(2)}, ${data.longitude.toFixed(2)}`
          : `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`),
      latitude,
      longitude,
      temperature: cw.temperature,
      windspeed: cw.windspeed,
      winddirection: cw.winddirection,
      weathercode: cw.weathercode,
      is_day: Boolean(cw.is_day),
      time: cw.time,
    }
  },
})
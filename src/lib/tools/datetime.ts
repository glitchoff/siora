import { tool } from 'ai'
import { z } from 'zod'

export const datetimeTool = tool({
  description: 'Get the current date and time in ISO format.',
  inputSchema: z.object({}),
  execute: async () => {
    return {
      datetime: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }
  },
})
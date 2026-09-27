import { tool } from 'ai'
import { z } from 'zod'
import { scrapeDuckDuckGo } from './duckduckgo-scrape'

export const duckduckgoSearchTool = tool({
  description: 'Search the web using DuckDuckGo.',
  inputSchema: z.object({
    query: z.string().describe('Search query'),
    maxResults: z.number().optional().default(10),
  }),
  execute: async ({ query, maxResults }) => {
    return scrapeDuckDuckGo(query, maxResults)
  },
})
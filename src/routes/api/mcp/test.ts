import { createFileRoute } from '@tanstack/react-router'

/**
 * Live connection test for an MCP endpoint.
 *
 * Stateless by design: nothing is persisted here. Persisting a server (and
 * encrypting its credential) is a separate concern — this route only answers
 * "does this endpoint work, and what does it negotiate", so it can be exercised
 * before any of that exists.
 */
export const Route = createFileRoute('/api/mcp/test')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { testConnection } = await import('#/lib/mcp/probe')

        let body: {
          url?: unknown
          transport?: unknown
          apiKey?: unknown
          headerName?: unknown
        }
        try {
          body = await request.json()
        } catch {
          return Response.json({ message: 'Expected a JSON body.' }, { status: 400 })
        }

        if (typeof body.url !== 'string' || body.url.length === 0) {
          return Response.json({ message: 'A `url` is required.' }, { status: 400 })
        }

        const transport =
          body.transport === 'sse' || body.transport === 'streamable-http'
            ? body.transport
            : undefined

        const result = await testConnection({
          url: body.url,
          transport,
          apiKey: typeof body.apiKey === 'string' && body.apiKey ? body.apiKey : undefined,
          headerName: typeof body.headerName === 'string' ? body.headerName : undefined,
        })

        // A rejected credential is a valid answer, not a server fault.
        return Response.json(result, { status: result.hardDead ? 410 : 200 })
      },
    },
  },
})

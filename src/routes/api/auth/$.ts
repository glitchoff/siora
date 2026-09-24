import { createFileRoute } from '@tanstack/react-router'
import { getAuth } from '#/lib/auth'

async function handle(request: Request) {
  const auth = await getAuth()
  return auth.handler(request)
}

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
})

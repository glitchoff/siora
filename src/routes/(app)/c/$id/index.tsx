import { createFileRoute } from '@tanstack/react-router'
import { ChatPage } from '#/components/chat/chat-page'
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/(app)/c/$id/')({
  // No runtime SSR: chat threads are per-user dynamic routes, served as the
  // static SPA shell and hydrated client-side. The Worker only runs /api/*.
  ssr: false,
  head: () => noindexHead('/c/new', 'Siora'),
  component: ThreadRoute,
})

function ThreadRoute() {
  const { id } = Route.useParams()
  return <ChatPage id={id} />
}
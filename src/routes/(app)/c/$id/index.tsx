import { createFileRoute } from '@tanstack/react-router'
import { ChatPage } from '#/components/chat/chat-page'

export const Route = createFileRoute('/(app)/c/$id/')({
  component: ThreadRoute,
})

function ThreadRoute() {
  const { id } = Route.useParams()
  return <ChatPage id={id} />
}
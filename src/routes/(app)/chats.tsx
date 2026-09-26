import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/(app)/chats')({
  beforeLoad: () => {
    throw redirect({ to: '/c/$id', params: { id: 'new' } })
  },
})

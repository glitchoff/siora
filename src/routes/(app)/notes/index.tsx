import { createFileRoute } from '@tanstack/react-router'
import NotesLibraryPage from '#/components/notes/notes-library'
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/(app)/notes/')({
  head: () => noindexHead('/notes', 'Notes - Siora'),
  component: NotesLibraryPage,
})

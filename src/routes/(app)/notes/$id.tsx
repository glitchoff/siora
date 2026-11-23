import { createFileRoute } from '@tanstack/react-router'
import NoteEditorPage from '#/components/notes/note-editor'
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/(app)/notes/$id')({
  head: () => noindexHead('/notes', 'Note - Siora'),
  component: NoteEditorPage,
})

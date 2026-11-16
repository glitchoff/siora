import { createFileRoute } from '@tanstack/react-router'
import FilesPage from '#/components/files/files-page'
import { noindexHead } from '#/lib/head'

export const Route = createFileRoute('/(app)/files')({
  head: () => noindexHead('/files', 'Files - Siora'),
  component: FilesPage,
})
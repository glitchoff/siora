import { createFileRoute } from '@tanstack/react-router'
import FilesPage from '#/components/files/files-page'

export const Route = createFileRoute('/(app)/files')({
  component: FilesPage,
})
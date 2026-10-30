'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import {
  DotsThree,
  ArrowSquareOut,
  Trash,
  SquaresFour,
  Warning,
  Image as PhosphorImage,
  FileVideo,
  FileAudio,
  FileDoc,
  FileZip,
  File,
  Copy,
  X,
  CheckSquare,
  MagnifyingGlass,
} from '@phosphor-icons/react'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { Skeleton } from '#/components/ui/skeleton'
import { Button } from '#/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '#/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { toast } from 'sonner'
import { cn } from '#/lib/utils'
import { VIDEO_EXTS, AUDIO_EXTS, OFFICE_EXTS } from '#/lib/files/preview'
import { FileLightbox } from '#/components/files/file-lightbox'

interface UploadFile {
  id: string
  threadId: string | null
  fileUrl: string
  fileName: string
  fileSize: number
  fileType: string
  createdAt: string
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  if (diff < 86400000) return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (diff < 604800000) return d.toLocaleDateString(undefined, { weekday: 'short' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function isImage(mime: string) {
  return mime.startsWith('image/')
}

const CAT_META: Record<string, { label: string; icon: typeof File }> = {
  images: { label: 'Images', icon: PhosphorImage },
  videos: { label: 'Videos', icon: FileVideo },
  audio: { label: 'Audio', icon: FileAudio },
  docs: { label: 'Documents', icon: FileDoc },
  archives: { label: 'Archives', icon: FileZip },
  other: { label: 'Other', icon: File },
}

function fileCategory(file: UploadFile) {
  const ext = file.fileName.split('.').pop()?.toLowerCase() ?? ''
  if (isImage(file.fileType)) return { key: 'images', ...CAT_META.images }
  if (VIDEO_EXTS.has(ext)) return { key: 'videos', ...CAT_META.videos }
  if (AUDIO_EXTS.has(ext)) return { key: 'audio', ...CAT_META.audio }
  if (OFFICE_EXTS.has(ext) || ext === 'pdf') return { key: 'docs', ...CAT_META.docs }
  if (['zip', 'tar', 'gz', '7z', 'rar'].includes(ext)) return { key: 'archives', ...CAT_META.archives }
  return { key: 'other', ...CAT_META.other }
}

const PAGE_SIZE = 20

function FileBox({
  file,
  index,
  onOpen,
  onDelete,
  active,
  selected,
  onToggleSelect,
}: {
  file: UploadFile
  index: number
  onOpen: (index: number) => void
  onDelete: (id: string) => void
  active?: boolean
  selected?: boolean
  onToggleSelect?: (id: string) => void
}) {
  const cat = fileCategory(file)
  const isVid = VIDEO_EXTS.has(file.fileName.split('.').pop()?.toLowerCase() ?? '')

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-card shadow-sm transition-all',
        active
          ? 'border-primary/70 shadow-md shadow-primary/10'
          : 'border-border/60 hover:border-border hover:shadow-md',
      )}
    >
      {active && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-gradient-to-r from-primary via-primary/60 to-transparent" />
      )}
      <button type="button" onClick={() => onOpen(index)} className="block w-full cursor-pointer bg-muted/30" title={file.fileName}>
        {isImage(file.fileType) ? (
          <img
            src={file.fileUrl}
            alt={file.fileName}
            className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            loading="lazy"
          />
        ) : isVid ? (
          <video
            src={file.fileUrl}
            preload="metadata"
            muted
            playsInline
            className="aspect-square w-full object-cover bg-black"
          />
        ) : (
          <div className="flex aspect-square w-full flex-col items-center justify-center gap-2">
            <cat.icon className="size-10 text-muted-foreground" />
            <span className="max-w-[80%] truncate px-2 text-[11px] text-muted-foreground">{file.fileName}</span>
          </div>
        )}
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onToggleSelect?.(file.id)
        }}
        className={cn(
          'absolute left-1.5 top-1.5 z-10 flex size-6 items-center justify-center rounded-md border backdrop-blur-sm transition-all',
          selected
            ? 'border-primary bg-primary text-white opacity-100'
            : 'border-white/60 bg-black/40 text-transparent opacity-0 group-hover:opacity-100',
        )}
        title={selected ? 'Deselect' : 'Select'}
      >
        <svg viewBox="0 0 16 16" fill="none" className="size-3.5">
          <path d="M3 8.5L6.5 12L13 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-2 pt-6 opacity-0 transition-opacity group-hover:opacity-100">
        <p className="truncate text-xs font-medium text-white">{file.fileName}</p>
        <p className="text-[10px] text-white/60">
          {formatSize(file.fileSize)} &middot; {formatDate(file.createdAt)}
        </p>
      </div>

      <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            navigator.clipboard.writeText(file.fileUrl)
            toast.success('Link copied')
          }}
          className="flex size-7 items-center justify-center rounded-lg bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/70"
          title="Copy link"
        >
          <Copy className="size-3.5" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button type="button" className="flex size-7 items-center justify-center rounded-lg bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/70" />
            }
          >
            <DotsThree className="size-3.5" weight="bold" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => onOpen(index)}>
              <SquaresFour className="size-3.5 mr-2" />
              Preview
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => window.open(file.fileUrl, '_blank')}>
              <ArrowSquareOut className="size-3.5 mr-2" />
              Open
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                navigator.clipboard.writeText(file.fileUrl)
                toast.success('Link copied')
              }}
            >
              <Copy className="size-3.5 mr-2" />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(file.id)}>
              <Trash className="size-3.5 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

export default function FilesPage() {
  const { user } = useUser()
  const [files, setFiles] = useState<UploadFile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const scrollRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const openAt = useCallback((index: number) => setLightboxIndex(index), [])

  const [query, setQueryState] = useState('')
  useEffect(() => {
    setQueryState(new URLSearchParams(window.location.search).get('q') ?? '')
  }, [])
  const queryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const setQuery = useCallback((q: string) => {
    setQueryState(q)
    clearTimeout(queryTimer.current)
    queryTimer.current = setTimeout(() => {
      const url = new URL(window.location.href)
      if (q) url.searchParams.set('q', q)
      else url.searchParams.delete('q')
      window.history.replaceState(null, '', url.toString())
    }, 300)
  }, [])

  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName
      const el = document.activeElement as HTMLElement | null
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && !el?.isContentEditable) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const [typeFilter, setTypeFilter] = useState<string | null>(null)

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const deleteSelected = useCallback(async () => {
    if (selected.size === 0) return
    try {
      await Promise.all(
        [...selected].map((id) =>
          fetch(`/api/uploads/${id}`, { method: 'DELETE' }).then((r) => {
            if (!r.ok) throw new Error()
          }),
        ),
      )
      setFiles((prev) => prev.filter((f) => !selected.has(f.id)))
      toast.success(`${selected.size} ${selected.size === 1 ? 'file' : 'files'} deleted`)
      setSelected(new Set())
    } catch {
      toast.error('Failed to delete some files')
    }
  }, [selected])

  const copyLinks = useCallback(() => {
    const urls = files.filter((f) => selected.has(f.id)).map((f) => f.fileUrl).join('\n')
    navigator.clipboard.writeText(urls)
    toast.success('Links copied')
  }, [selected, files])

  const loadInitial = useCallback(async () => {
    if (!user || user.anon) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const r = await fetch(`/api/uploads?limit=${PAGE_SIZE}`)
      if (!r.ok) throw new Error()
      const data = (await r.json()) as { uploads?: UploadFile[]; nextCursor?: string }
      setFiles(data.uploads ?? [])
      setNextCursor(data.nextCursor ?? null)
    } catch {
      toast.error('Failed to load files')
    } finally {
      setLoading(false)
    }
  }, [user])

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const r = await fetch(`/api/uploads?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(nextCursor)}`)
      if (!r.ok) throw new Error()
      const data = (await r.json()) as { uploads?: UploadFile[]; nextCursor?: string }
      setFiles((prev) => [...prev, ...(data.uploads ?? [])])
      setNextCursor(data.nextCursor ?? null)
    } catch {
      toast.error('Failed to load more files')
    } finally {
      setLoadingMore(false)
    }
  }, [nextCursor, loadingMore])

  const handleDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      const r = await fetch(`/api/uploads/${deleteTarget}`, { method: 'DELETE' })
      if (!r.ok) throw new Error()
      setFiles((prev) => prev.filter((f) => f.id !== deleteTarget))
      toast.success('File deleted')
    } catch {
      toast.error('Failed to delete file')
    } finally {
      setDeleting(false)
      setDeleteTarget(null)
    }
  }, [deleteTarget, deleting])

  useEffect(() => {
    loadInitial()
  }, [loadInitial])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !nextCursor) return
    const handleScroll = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => {
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 400) loadMore()
      }, 200)
    }
    el.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', handleScroll)
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [nextCursor, loadMore])

  const columnsClass = 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'

  const visibleFiles = useMemo(() => {
    const base = files.filter((f) => {
      if (typeFilter && fileCategory(f).key !== typeFilter) return false
      if (query.trim() && !f.fileName.toLowerCase().includes(query.trim().toLowerCase())) return false
      return true
    })
    return [...base].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [files, typeFilter, query])

  const lightboxFiles = useMemo(
    () =>
      visibleFiles.map((f) => ({
        id: f.id,
        url: f.fileUrl,
        filename: f.fileName,
        sizeBytes: f.fileSize,
        fileType: f.fileType,
        createdAt: f.createdAt,
        threadId: f.threadId,
      })),
    [visibleFiles],
  )

  if (!user || user.anon) {
    return (
      <div className="flex h-full flex-1 items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">Sign in to view your files</p>
          <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="relative flex h-full flex-1 min-h-0">
      <div
        ref={scrollRef}
        className={cn(
          'flex h-full flex-1 flex-col overflow-y-auto p-4 lg:p-8 min-w-0 thin-scrollbar',
          lightboxIndex !== null && 'sm:max-w-[50%]',
        )}
      >
        <div className="mx-auto w-full max-w-5xl">
          <div className="mb-3 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-semibold tracking-tight">Uploads</h1>
            </div>
          </div>

          <div className="relative mb-3">
            <MagnifyingGlass className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search uploads…  ( / )"
              className="h-9 w-full rounded-lg border border-border/60 bg-card pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setTypeFilter(null)}
              className={cn(
                'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all md:h-7',
                typeFilter === null
                  ? 'border-primary/30 bg-primary/10 text-foreground'
                  : 'border-border/60 bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              All
            </button>
            {Object.entries(CAT_META).map(([key, meta]) => {
              const count = files.filter((f) => fileCategory(f).key === key).length
              if (count === 0) return null
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTypeFilter(typeFilter === key ? null : key)}
                  className={cn(
                    'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all md:h-7',
                    typeFilter === key
                      ? 'border-primary/30 bg-primary/10 text-foreground'
                      : 'border-border/60 bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  <meta.icon className="size-3 text-muted-foreground" />
                  {meta.label}
                </button>
              )
            })}
          </div>

          {selected.size > 0 && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
              <CheckSquare className="size-4 shrink-0 text-primary" weight="fill" />
              <span className="min-w-0 truncate text-sm font-medium text-foreground tabular-nums">
                {selected.size} selected
              </span>
              <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={copyLinks}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:w-auto sm:px-2.5"
                  title="Copy links"
                >
                  <Copy className="size-4" />
                  <span className="ml-1.5 hidden text-xs font-medium sm:inline">Copy links</span>
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-destructive transition-colors hover:bg-destructive/10 sm:w-auto sm:px-2.5"
                  title="Delete selected"
                >
                  <Trash className="size-4" />
                  <span className="ml-1.5 hidden text-xs font-medium sm:inline">Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:w-auto sm:px-2.5"
                  title="Clear selection"
                >
                  <X className="size-4" />
                  <span className="ml-1.5 hidden text-xs font-medium sm:inline">Clear</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square rounded-xl" />
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-16 text-center">
              <PhosphorImage size={48} className="text-muted-foreground/30" />
              <p className="text-sm text-muted-foreground">No files uploaded yet</p>
              <p className="text-xs text-muted-foreground/60">Files you upload in chats will appear here</p>
            </div>
          ) : visibleFiles.length > 0 ? (
            <div className={columnsClass}>
              {visibleFiles.map((file) => (
                <FileBox
                  key={file.id}
                  file={file}
                  index={visibleFiles.indexOf(file)}
                  onOpen={openAt}
                  onDelete={setDeleteTarget}
                  active={lightboxIndex === visibleFiles.indexOf(file)}
                  selected={selected.has(file.id)}
                  onToggleSelect={toggleSelect}
                />
              ))}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">No files match this filter</p>
          )}

          {loadingMore && (
            <div className="flex justify-center py-6">
              <span className="size-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            </div>
          )}
        </div>

        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogMedia>
                <Warning className="text-destructive" />
              </AlertDialogMedia>
              <AlertDialogTitle>Delete this file?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete the file from storage. You cannot undo this action.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {lightboxIndex !== null && lightboxFiles.length > 0 && (
        <FileLightbox
          key="file-lightbox"
          files={lightboxFiles}
          index={Math.min(lightboxIndex, lightboxFiles.length - 1)}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
          onLoadMore={loadMore}
          hasMore={!!nextCursor}
        />
      )}
    </div>
  )
}
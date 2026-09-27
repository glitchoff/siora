import { create } from 'zustand'
import { toast } from 'sonner'
import { updateFeatureUsage } from '#/lib/use-user'
import { useChatStore } from '#/lib/stores/chat'
import {
  normalizeMimeType,
  UPLOAD_ALLOWED_TYPES,
  UPLOAD_ALLOWED_EXTENSIONS,
  UPLOAD_MAX_BYTES,
} from '#/lib/upload-config'
import type { FileUIPart } from 'ai'

export type UploadStatus = 'pending' | 'uploading' | 'done' | 'error'

export interface UploadItem {
  id: string
  file: File
  status: UploadStatus
  /** 0â€“100 */
  progress: number
  /** Public URL â€” set after confirm */
  url?: string
  mediaType: string
  error?: string
}

interface UploadState {
  uploads: UploadItem[]
  addFile: (file: File, autoUpload?: boolean, initialError?: string) => Promise<void>
  removeUpload: (id: string) => void
  clearUploads: () => void
  isUploading: boolean
  whenSettled: () => Promise<void>
  getFileParts: () => FileUIPart[]
  processQueue: () => Promise<void>
  uploadFile: (id: string) => Promise<void>
}

function localId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

const settleWaiters = new Set<() => void>()

function settleIfIdle(isUploading: boolean) {
  if (isUploading || settleWaiters.size === 0) return
  const waiters = [...settleWaiters]
  settleWaiters.clear()
  for (const w of waiters) w()
}

const SETTLE_TIMEOUT_MS = 60_000

function patchUpload(
  uploads: UploadItem[],
  id: string,
  patch: Partial<UploadItem>,
): UploadItem[] {
  return uploads.map((u) => (u.id === id ? { ...u, ...patch } : u))
}

export const useUploadStore = create<UploadState>((set, get) => ({
  uploads: [],
  isUploading: false,

  whenSettled: () => {
    if (!get().isUploading) return Promise.resolve()
    return new Promise<void>((resolve) => {
      settleWaiters.add(resolve)
      setTimeout(resolve, SETTLE_TIMEOUT_MS)
    })
  },

  getFileParts: (): FileUIPart[] =>
    get()
      .uploads.filter((u) => u.status === 'done' && u.url)
      .map((u) => ({
        type: 'file' as const,
        url: u.url!,
        mediaType: u.mediaType,
        filename: u.file.name,
      })),

  removeUpload: (id) => {
    const item = get().uploads.find((u) => u.id === id)
    if (item && item.url && item.url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(item.url)
      } catch (e) {
        console.error('Failed to revoke object URL on remove:', e)
      }
    }
    set((s) => {
      const nextUploads = s.uploads.filter((u) => u.id !== id)
      const isUploading = nextUploads.some((u) => u.status === 'uploading' || u.status === 'pending')
      settleIfIdle(isUploading)
      return { uploads: nextUploads, isUploading }
    })
  },

  clearUploads: () => {
    get().uploads.forEach((u) => {
      if (u.url && u.url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(u.url)
        } catch (e) {
          console.error('Failed to revoke object URL on clear:', e)
        }
      }
    })
    settleIfIdle(false)
    set({ uploads: [], isUploading: false })
  },

  addFile: async (file: File, autoUpload = true, initialError?: string) => {
    const id = localId()
    const localUrl = URL.createObjectURL(file)
    const mediaType = normalizeMimeType(file.name, file.type)

    const item: UploadItem = {
      id,
      file,
      status: initialError ? 'error' : 'pending',
      progress: 0,
      url: localUrl,
      mediaType,
      error: initialError,
    }

    set((s) => ({
      uploads: [...s.uploads, item],
      isUploading: s.isUploading || (autoUpload && !initialError),
    }))

    if (autoUpload && !initialError) {
      await get().uploadFile(id)
    }
  },

  uploadFile: async (id: string) => {
    const item = get().uploads.find((u) => u.id === id)
    if (!item || (item.status !== 'pending' && item.status !== 'error')) return

    const file = item.file
    const localUrl = item.url

    set((s) => ({
      uploads: patchUpload(s.uploads, id, { status: 'uploading', progress: 0, error: undefined }),
      isUploading: true,
    }))

    try {
      const threadId = useChatStore.getState().currentId
      const step1Res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileType: item.mediaType,
          fileSize: file.size,
          threadId,
        }),
      })

      if (!step1Res.ok) {
        const data = (await step1Res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? 'Failed to request upload.')
      }

      const { uploadUrl, key, fileId } = (await step1Res.json()) as {
        uploadUrl: string
        key: string
        fileId: string
      }

      set((s) => ({ uploads: patchUpload(s.uploads, id, { status: 'uploading', progress: 0 }) }))

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('PUT', uploadUrl)
        xhr.setRequestHeader('Content-Type', item.mediaType)

        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) return
          const pct = Math.round((e.loaded / e.total) * 95)
          set((s) => ({ uploads: patchUpload(s.uploads, id, { progress: pct }) }))
        }

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve()
          else reject(new Error(`R2 PUT failed (${xhr.status})`))
        }
        xhr.onerror = () => reject(new Error('Network error during upload.'))
        xhr.send(file)
      })

      const step2Res = await fetch('/api/upload/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, fileId, fileName: file.name, fileType: item.mediaType, fileSize: file.size, threadId }),
      })

      if (!step2Res.ok) {
        const data = (await step2Res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? 'Failed to confirm upload.')
      }

      const { fileUrl, used, limit, allowed } = (await step2Res.json()) as {
        fileUrl: string
        used: number
        limit: number
        allowed: boolean
      }

      updateFeatureUsage('file_upload', { used, limit, allowed })

      if (localUrl && localUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(localUrl)
        } catch (e) {
          console.error('Failed to revoke object URL:', e)
        }
      }

      set((s) => {
        const nextUploads = patchUpload(s.uploads, id, { status: 'done', progress: 100, url: fileUrl })
        const isUploading = nextUploads.some((u) => u.status === 'uploading' || u.status === 'pending')
        settleIfIdle(isUploading)
        return { uploads: nextUploads, isUploading }
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.'
      toast.error(msg)
      set((s) => {
        const nextUploads = patchUpload(s.uploads, id, { status: 'error', error: msg })
        const isUploading = nextUploads.some((u) => u.status === 'uploading' || u.status === 'pending')
        settleIfIdle(isUploading)
        return { uploads: nextUploads, isUploading }
      })
    }
  },

  processQueue: async () => {
    const pendingItems = get().uploads.filter((u) => u.status === 'pending')
    if (pendingItems.length === 0) return
    await Promise.all(pendingItems.map((item) => get().uploadFile(item.id)))
  },
}))

export { UPLOAD_ALLOWED_TYPES, UPLOAD_ALLOWED_EXTENSIONS, UPLOAD_MAX_BYTES }
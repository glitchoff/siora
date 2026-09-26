/**
 * Message normalization for the model request.
 *
 * UI messages stored/streamed by the app are close to SDK-native shape but
 * carry legacy/extra part types (`image`, file parts on non-vision models)
 * that `convertToModelMessages` can't handle.
 *
 * Ported from siora-chat `app/api/chat/format-messages.ts` — the sandbox note
 * is dropped because there is no sandbox here yet.
 */

/** Loose shape of a UI message part as persisted on the wire. */
export type ChatPart = {
  type?: string
  text?: string
  output?: unknown
  url?: string
  mediaType?: string
  filename?: string
  state?: unknown
  errorText?: string
}

/** Best-effort media-type guess from a URL's extension. */
function guessMediaType(url: string, isImage: boolean): string | undefined {
  const ext = url.split('?')[0].split('#')[0].split('.').pop()?.toLowerCase()
  const byExt: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    csv: 'text/csv',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }
  return byExt[ext ?? ''] ?? (isImage ? 'image/jpeg' : undefined)
}

export type ModelFileSupport = {
  /** Model can safely receive native image parts inline. */
  imageParts: boolean
  /** Model can safely receive native non-image file parts (PDF, docs, …). */
  fileParts: boolean
}

/**
 * Normalize UI message parts into the SDK-native shape that
 * `convertToModelMessages` understands. The only transform kept is
 * `image`/`file`-with-URL → description text (+ native file part for
 * models that accept it). Everything else passes through verbatim.
 */
export function formatMessagesForModel(
  messages: Omit<UIMessage, 'id'>[],
  fileSupport: ModelFileSupport = { imageParts: true, fileParts: true },
): Omit<UIMessage, 'id'>[] {
  return messages.map((msg) => {
    const nativeParts: ChatPart[] = []

    for (const part of (msg.parts as ChatPart[]) ?? []) {
      if (!part || typeof part !== 'object') {
        nativeParts.push(part)
        continue
      }

      const partType = part.type as string | undefined

      // Normalize file/image parts: always add a text description so the
      // model sees file info even without vision. Keep the native file part
      // only when the model can safely accept it.
      if (partType === 'image' || (partType === 'file' && part.url)) {
        const url = part.url as string
        const mediaType =
          part.mediaType || guessMediaType(url, partType === 'image') || 'application/octet-stream'
        const filename = (part.filename as string) || (partType === 'image' ? 'image' : 'file')

        const isSvg = mediaType === 'image/svg+xml' || url.toLowerCase().includes('.svg')
        const isImage = mediaType.startsWith('image/') && !isSvg
        const canSendNative = isSvg
          ? false
          : isImage
            ? fileSupport.imageParts
            : fileSupport.fileParts
        const description = canSendNative
          ? `[User uploaded: "${filename}" (${mediaType})]`
          : `[User uploaded: "${filename}" (${mediaType}) — not sent inline]`
        nativeParts.push({ type: 'text', text: description } as ChatPart)

        if (canSendNative) {
          nativeParts.push({ type: 'file', url, mediaType, filename } as ChatPart)
        }
        continue
      }

      // Native parts (text, reasoning, file): verbatim.
      nativeParts.push(part)
    }

    return { ...msg, parts: nativeParts } as Omit<UIMessage, 'id'>
  })
}

// Local UIMessage type reference to avoid a runtime import in a lib module.
type UIMessage = import('ai').UIMessage

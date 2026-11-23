'use client'

/**
 * A note, embedded in the side pane as an iframe.
 *
 * This is how Claude Docs does it: the document is a real page served from its
 * own route, and the host frames it (`sandbox="allow-scripts allow-same-origin"`)
 * rather than rendering the document inside the chat tree. The payoff is that
 * the editor is a standalone surface — it can own its own layout, comment rail,
 * menus and keyboard handling without fighting the chat's flexbox.
 *
 * The page is `/notes/$id`. It is same-origin, so `postMessage` is available
 * for the host to talk to it later (open a note, jump to a block, refresh after
 * the model edits it).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleNotch } from '@phosphor-icons/react'

export function NoteFrame({ noteId }: { noteId: string }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [loaded, setLoaded] = useState(false)

  // Reload when the model edits the note mid-turn: the frame owns its document,
  // so it will not see a database change on its own.
  const reload = useCallback(() => {
    setLoaded(false)
    if (ref.current) ref.current.src = `/notes/${noteId}`
  }, [noteId])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.type === 'siora:note-changed') reload()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [reload])

  return (
    <div className="relative h-full w-full">
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-background">
          <CircleNotch className="size-5 animate-spin text-muted-foreground" />
        </div>
      )}
      <iframe
        ref={ref}
        src={`/notes/${noteId}?embed=1`}
        title="Note"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
        allow="clipboard-write"
        onLoad={() => setLoaded(true)}
        className="h-full w-full border-0"
      />
    </div>
  )
}

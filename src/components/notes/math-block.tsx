'use client'

/**
 * A display-math block.
 *
 * This is the structural fix for the `$` collision (TICKET-108): math lives in
 * its own block type, so a `$` in prose can only ever mean money. The block
 * renders KaTeX; editing shows the LaTeX source.
 */
import { useEffect, useRef, useState } from 'react'
import katex from 'katex'
import type { LatexBlock } from '#/lib/notes/blocks'
import { cn } from '#/lib/utils'

export function MathBlock({
  block,
  onChange,
  readOnly,
}: {
  block: LatexBlock
  onChange: (b: LatexBlock) => void
  readOnly?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (!ref.current) return
    try {
      katex.render(block.source, ref.current, { displayMode: true, throwOnError: true, trust: false })
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [block.source])

  return (
    <figure className="not-prose my-2">
      {editing && !readOnly ? (
        <textarea
          autoFocus
          value={block.source}
          onChange={(e) => onChange({ ...block, source: e.target.value })}
          onBlur={() => setEditing(false)}
          className="w-full rounded-md border border-border/60 bg-background p-3 font-mono text-xs outline-none focus:ring-2 focus:ring-ring/20"
          rows={4}
          spellCheck={false}
        />
      ) : (
        <div
          onClick={() => !readOnly && setEditing(true)}
          className={cn(
            'overflow-x-auto rounded-lg border border-border/40 bg-muted/20 px-4 py-3 text-center',
            !readOnly && 'cursor-text hover:border-border',
          )}
          title={readOnly ? undefined : 'Click to edit LaTeX'}
        >
          {error ? (
            <code className="text-xs text-red-500">{block.source}</code>
          ) : (
            <div ref={ref} />
          )}
        </div>
      )}
      {block.caption && <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">{block.caption}</figcaption>}
    </figure>
  )
}

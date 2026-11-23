'use client'

/**
 * One block, rendered and editable.
 *
 * Editing model: each block owns a single contenteditable / input surface and
 * reports the new value upward. There is no editor framework, on purpose —
 * the block model is ours and it has to round-trip to the model, so an
 * external editor's internal document would only get in the way.
 */
import { useEffect, useRef, useState } from 'react'
import { DotsThree, Smiley, ChatCircle, Trash, Plus, CaretDown, CaretRight } from '@phosphor-icons/react'
import type { Block, TableBlock } from '#/lib/notes/blocks'
import { cn } from '#/lib/utils'
import { ChartView } from './chart-view'
import { DiagramView } from './diagram-view'
import { MathBlock } from './math-block'

const TONE_STYLE: Record<string, string> = {
  note: 'border-border bg-muted/40',
  warning: 'border-amber-500/30 bg-amber-500/10',
  success: 'border-emerald-500/30 bg-emerald-500/10',
  danger: 'border-red-500/30 bg-red-500/10',
}

const CHIP_STYLE: Record<string, string> = {
  neutral: 'bg-muted text-muted-foreground',
  accent: 'bg-primary/12 text-primary',
  success: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  warning: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  danger: 'bg-red-500/15 text-red-600 dark:text-red-400',
}

/** Markdown-lite inline, rendered as React nodes (no dangerouslySetInnerHTML). */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\([^)\s]+\))/g)
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null
        if (p.startsWith('**') && p.endsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>
        if (p.startsWith('`') && p.endsWith('`'))
          return (
            <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
              {p.slice(1, -1)}
            </code>
          )
        if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p)
        if (link)
          return (
            <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
              {link[1]}
            </a>
          )
        return <span key={i}>{p}</span>
      })}
    </>
  )
}

/** A contenteditable that only commits on blur / Enter, so caret never jumps. */
function EditableText({
  value,
  onChange,
  className,
  placeholder,
  as = 'div',
  multiline = true,
}: {
  value: string
  onChange: (v: string) => void
  className?: string
  placeholder?: string
  as?: 'div' | 'h2' | 'h3' | 'h4' | 'h5'
  multiline?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused && ref.current && ref.current.textContent !== value) {
      ref.current.textContent = value
    }
  }, [value, focused])

  const Tag = as as 'div'

  return (
    <Tag
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      tabIndex={0}
      data-placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        setFocused(false)
        onChange(e.currentTarget.textContent ?? '')
      }}
      onKeyDown={(e) => {
        if (!multiline && e.key === 'Enter') {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).blur()
        }
      }}
      onPaste={(e) => {
        e.preventDefault()
        const text = e.clipboardData.getData('text/plain')
        document.execCommand('insertText', false, text)
      }}
      className={cn(
        'outline-none focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground/50',
        className,
      )}
    />
  )
}

function TableView({
  block,
  onChange,
}: {
  block: TableBlock
  onChange: (b: TableBlock) => void
}) {
  const setCell = (r: number, c: number, text: string) => {
    const rows = block.rows.map((row, ri) =>
      ri === r ? row.map((cell, ci) => (ci === c ? { ...cell, text } : cell)) : row,
    )
    onChange({ ...block, rows })
  }
  const addRow = () =>
    onChange({ ...block, rows: [...block.rows, block.header.map(() => ({ text: '' }))] })
  const addCol = () =>
    onChange({
      ...block,
      header: [...block.header, `Column ${block.header.length + 1}`],
      rows: block.rows.map((r) => [...r, { text: '' }]),
    })

  return (
    <div className="not-prose overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {block.header.map((h, i) => (
              <th key={i} className="border border-border/60 bg-muted/50 px-3 py-2 text-left font-medium text-foreground">
                <EditableText value={h} multiline={false} onChange={(v) => {
                  const header = [...block.header]
                  header[i] = v
                  onChange({ ...block, header })
                }} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {block.header.map((_, c) => {
                const cell = row[c] ?? { text: '' }
                return (
                  <td key={c} className="border border-border/60 px-3 py-2 align-top">
                    {cell.chip ? (
                      <span className={cn('inline-block rounded-full px-2 py-0.5 text-xs font-medium', CHIP_STYLE[cell.chip.tone ?? 'neutral'])}>
                        {cell.chip.label}
                      </span>
                    ) : (
                      <EditableText value={cell.text} onChange={(v) => setCell(r, c, v)} placeholder="—" />
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1 flex gap-2 opacity-0 transition-opacity group-hover/block:opacity-100 focus-within:opacity-100">
        <button type="button" onClick={addRow} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground">
          <Plus className="size-3" /> Row
        </button>
        <button type="button" onClick={addCol} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground">
          <Plus className="size-3" /> Column
        </button>
      </div>
    </div>
  )
}

function CsvView({ block, onChange }: { block: Extract<Block, { type: 'csv' }>; onChange: (b: Block) => void }) {
  const rows = block.source
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '').trim()))
  const header = rows[0] ?? []
  const body = rows.slice(1)

  return (
    <div className="not-prose overflow-x-auto">
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr>
            {header.map((h, i) => (
              <th key={i} className="border border-border/60 bg-muted/50 px-3 py-1.5 text-left font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => (
                <td key={ci} className="border border-border/60 px-3 py-1.5">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <details className="mt-1">
        <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">Edit CSV</summary>
        <textarea
          value={block.source}
          onChange={(e) => onChange({ ...block, source: e.target.value })}
          className="mt-1 h-32 w-full rounded-md border border-border/60 bg-background p-2 font-mono text-xs outline-none focus:ring-2 focus:ring-ring/20"
        />
      </details>
    </div>
  )
}

export function BlockView({
  block,
  onChange,
  onDelete,
  onComment,
  readOnly,
  commentCount,
}: {
  block: Block
  onChange: (b: Block) => void
  onDelete: () => void
  onComment: () => void
  readOnly?: boolean
  commentCount?: number
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [reactions, setReactions] = useState<string[]>([])
  const [tasksOpen, setTasksOpen] = useState(true)

  const Editable = ({ value, className, placeholder, as, multiline }: { value: string; className?: string; placeholder?: string; as?: 'div' | 'h2' | 'h3' | 'h4' | 'h5'; multiline?: boolean }) =>
    readOnly ? (
      <div className={className}>
        <Inline text={value} />
      </div>
    ) : (
      <EditableText value={value} className={className} placeholder={placeholder} as={as} multiline={multiline} onChange={(v) => onChange({ ...block, text: v } as Block)} />
    )

  let content: React.ReactNode

  switch (block.type) {
    case 'heading': {
      const sizes: Record<number, string> = {
        1: 'text-2xl font-semibold tracking-tight mt-8 mb-3',
        2: 'text-xl font-semibold tracking-tight mt-7 mb-2.5',
        3: 'text-lg font-semibold mt-6 mb-2',
        4: 'text-base font-semibold mt-5 mb-1.5',
      }
      const tags = { 1: 'h2', 2: 'h3', 3: 'h4', 4: 'h5' } as const
      content = (
        <Editable
          value={block.text}
          as={tags[block.level]}
          multiline={false}
          className={cn(sizes[block.level], 'text-foreground')}
          placeholder="Heading"
        />
      )
      break
    }
    case 'text':
      content = (
        <Editable
          value={block.text}
          className="whitespace-pre-wrap text-[15px] leading-7 text-foreground/90"
          placeholder="Write something…"
        />
      )
      break
    case 'list':
      content = (
        <ul className={cn('space-y-1.5 pl-5 text-[15px] leading-7', block.ordered ? 'list-decimal' : 'list-disc')}>
          {block.items.map((item, i) => (
            <li key={i}>
              {readOnly ? (
                <Inline text={item} />
              ) : (
                <EditableText
                  value={item}
                  onChange={(v) => {
                    const items = [...block.items]
                    items[i] = v
                    onChange({ ...block, items })
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )
      break
    case 'tasks':
      content = (
        <div>
          <button
            type="button"
            onClick={() => setTasksOpen((o) => !o)}
            className="mb-1 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {tasksOpen ? <CaretDown className="size-3" /> : <CaretRight className="size-3" />}
            {block.items.filter((i) => i.done).length}/{block.items.length} done
          </button>
          {tasksOpen && (
            <ul className="space-y-1.5">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (readOnly) return
                      const items = block.items.map((it, ii) => (ii === i ? { ...it, done: !it.done } : it))
                      onChange({ ...block, items })
                    }}
                    className={cn(
                      'mt-1 flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
                      item.done ? 'border-primary bg-primary text-white' : 'border-border hover:border-primary/60',
                    )}
                    aria-label={item.done ? 'Mark not done' : 'Mark done'}
                  >
                    {item.done && (
                      <svg viewBox="0 0 16 16" className="size-3" fill="none">
                        <path d="M3 8.5L6.5 12L13 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                  <span className={cn('text-[15px] leading-7', item.done && 'text-muted-foreground line-through')}>
                    <Inline text={item.text} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )
      break
    case 'table':
      content = <TableView block={block} onChange={onChange} />
      break
    case 'chart':
      content = <ChartView block={block} />
      break
    case 'diagram':
      content = <DiagramView block={block} />
      break
    case 'latex':
      content = <MathBlock block={block} onChange={onChange} readOnly={readOnly} />
      break
    case 'csv':
      content = <CsvView block={block} onChange={onChange} />
      break
    case 'image':
      content = (
        <figure className="not-prose">
          <img src={block.url} alt={block.alt ?? ''} className="w-full rounded-lg border border-border/60" />
          {block.caption && <figcaption className="mt-1.5 text-xs text-muted-foreground">{block.caption}</figcaption>}
        </figure>
      )
      break
    case 'callout':
      content = (
        <div className={cn('not-prose rounded-lg border px-4 py-3', TONE_STYLE[block.tone])}>
          {block.title && <p className="mb-0.5 text-sm font-semibold">{block.title}</p>}
          <Editable value={block.text} className="text-[15px] leading-7" placeholder="Note…" />
        </div>
      )
      break
    case 'quote':
      content = (
        <blockquote className="not-prose border-l-2 border-border pl-4 text-[15px] leading-7 text-muted-foreground">
          <Editable value={block.text} className="italic" placeholder="Quote…" />
          {block.attribution && <footer className="mt-1 text-xs not-italic">— {block.attribution}</footer>}
        </blockquote>
      )
      break
    case 'divider':
      content = <hr className="my-2 border-border/60" />
      break
    default:
      content = null
  }

  const hoverable = block.type !== 'divider'

  return (
    <div className="group/block relative -mx-2 rounded-md px-2 py-1 transition-colors hover:bg-muted/20">
      {content}

      {hoverable && (
        <div className="absolute -left-11 top-0.5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/block:opacity-100 focus-within:opacity-100 max-md:hidden">
          <button
            type="button"
            onClick={onComment}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Comment"
          >
            <ChatCircle className="size-3.5" />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              title="More"
            >
              <DotsThree className="size-4" weight="bold" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute left-0 top-8 z-50 w-44 overflow-hidden rounded-lg border border-border/60 bg-popover p-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      onComment()
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted"
                  >
                    <ChatCircle className="size-3.5" /> Comment
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReactions((r) => [...r, '👍'])
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted"
                  >
                    <Smiley className="size-3.5" /> Add reaction
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDelete()
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-red-500 hover:bg-red-500/10"
                  >
                    <Trash className="size-3.5" /> Delete {block.type === 'table' ? 'table' : 'block'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {(reactions.length > 0 || (commentCount ?? 0) > 0) && (
        <div className="mt-1 flex items-center gap-1.5">
          {reactions.length > 0 && (
            <button
              type="button"
              onClick={() => setReactions([])}
              className="rounded-full border border-border/60 px-2 py-0.5 text-[11px] hover:bg-muted"
            >
              👍 {reactions.length}
            </button>
          )}
          {(commentCount ?? 0) > 0 && (
            <button
              type="button"
              onClick={onComment}
              className="flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChatCircle className="size-3" /> {commentCount}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

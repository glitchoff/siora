/**
 * Reusable sort + filter state for an admin table.
 *
 * Every admin table is client-side over a streamed or fetched array, so the same
 * two operations show up on each tab. Keeping them here means the sort rules
 * (numeric vs string, nulls last, stable tie-break) are decided once instead of
 * three times with subtle differences.
 *
 * Usage:
 *   const table = useTableState(users, {
 *     columns: {
 *       name:    { get: (u) => u.name, type: 'text' },
 *       messages:{ get: (u) => u.message_count, type: 'number' },
 *       joined:  { get: (u) => u.created_at, type: 'date' },
 *     },
 *     defaultSort: 'joined',
 *     searchFields: [(u) => u.name, (u) => u.email],
 *   })
 */
import { useMemo, useState } from 'react'

export type SortType = 'text' | 'number' | 'date'

export interface ColumnDef<T> {
  get: (row: T) => string | number | null | undefined
  type: SortType
}

export interface TableColumnDefs<T> {
  [key: string]: ColumnDef<T>
}

export interface UseTableStateOptions<T, K extends string> {
  columns: Record<K, ColumnDef<T>>
  /** Must be one of `columns`; typed loosely so `K` infers from `columns`. */
  defaultSort?: string
  defaultDir?: 'asc' | 'desc'
  /** Values a free-text search should match against. */
  searchFields?: Array<(row: T) => string | null | undefined>
  /** Optional predicate filters, applied before search. */
  filters?: Record<string, (row: T) => boolean>
}

type AriaSort = 'none' | 'ascending' | 'descending'

/** Compare two values of one column type. Nulls always sort last. */
function compare(a: unknown, b: unknown, type: SortType): number {
  const aNull = a === null || a === undefined || a === ''
  const bNull = b === null || b === undefined || b === ''
  if (aNull && bNull) return 0
  if (aNull) return 1
  if (bNull) return -1

  if (type === 'number') return Number(a) - Number(b)
  if (type === 'date') {
    return new Date(String(a)).getTime() - new Date(String(b)).getTime()
  }
  return String(a).localeCompare(String(b), undefined, { sensitivity: 'base' })
}

export function useTableState<T, K extends string>(
  rows: T[],
  opts: UseTableStateOptions<T, K>,
) {
  // `defaultSort` is a plain string so `K` infers from `columns` alone; narrow
  // it here instead of at the call site.
  const initialSort = (
    opts.defaultSort && opts.defaultSort in opts.columns ? opts.defaultSort : undefined
  ) as K | undefined

  const [sort, setSort] = useState<K | undefined>(initialSort)
  const [dir, setDir] = useState<'asc' | 'desc'>(opts.defaultDir ?? 'desc')
  const [query, setQuery] = useState('')
  const [filterKey, setFilterKey] = useState<string | null>(null)

  /** Clicking a header sorts by it; clicking again flips direction. */
  const toggleSort = (key: K) => {
    if (sort === key) {
      setDir((d) => (d === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSort(key)
    // Numbers and dates read best newest/biggest first; text reads best A-Z.
    setDir(opts.columns[key].type === 'text' ? 'asc' : 'desc')
  }

  const { columns, searchFields } = opts
  const filters = opts.filters

  const result = useMemo(() => {
    let out = rows

    if (filterKey && filters?.[filterKey]) {
      const pred = filters[filterKey]
      out = out.filter(pred)
    }

    const q = query.trim().toLowerCase()
    if (q && searchFields?.length) {
      out = out.filter((row) =>
        searchFields.some((f) =>
          String(f(row) ?? '').toLowerCase().includes(q),
        ),
      )
    }

    if (sort) {
      const { get, type } = columns[sort]
      // Copy before sorting: `rows` is often store state, and sort() mutates.
      out = [...out].sort((a, b) => {
        const c = compare(get(a), get(b), type)
        return dir === 'asc' ? c : -c
      })
    }

    return out
    // Depend on the values, not on `opts`: every call site passes an inline
    // object literal, so `opts` has a new identity on each render. Listing it
    // here made the memo recompute (and re-sort the whole table) on every
    // keystroke and every unrelated state change.
  }, [rows, sort, dir, query, filterKey, columns, filters, searchFields])

  return {
    rows: result,
    sort,
    dir,
    toggleSort,
    query,
    setQuery,
    filterKey,
    setFilterKey,
    /** Props for a `<th>`; spread onto the TableHead. */
    sortProps: (key: K) => ({
      onClick: () => toggleSort(key),
      'aria-sort': (sort === key
        ? dir === 'asc'
          ? 'ascending'
          : 'descending'
        : 'none') as AriaSort,
      className: 'cursor-pointer select-none whitespace-nowrap',
    }),
    /** Arrow glyph for the active column, or a faint hint. */
    sortIcon: (key: K) => (sort === key ? (dir === 'asc' ? '↑' : '↓') : '↕'),
  } as const
}

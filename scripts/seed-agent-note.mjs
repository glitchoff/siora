/**
 * Seed a realistic demo note owned by the AGENT TEST ACCOUNT.
 *
 * The point is a screenshot that proves the editor renders real content:
 * prose, a table with cells, a ticked task list, and a chart. Uses the same
 * block model the tools and editor share (`src/lib/notes/blocks.ts`), so if
 * this renders, the real path renders.
 *
 *   node scripts/seed-agent-note.mjs
 */
import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'
import { randomUUID } from 'node:crypto'

config({ path: ['.env.local', '.env'] })
const sql = neon(process.env.DATABASE_URL ?? process.env.NEON_DB_URL)

const USER_ID = 'agenttestuser000000000000000000'
const TITLE = 'Semester study plan'

const b = (type, extra = {}) => ({ id: randomUUID(), type, ...extra })

const doc = [
  {
    id: randomUUID(),
    title: 'Plan',
    depth: 0,
    blocks: [
      b('heading', { level: 1, text: 'Semester study plan' }),
      b('text', {
        text: 'A working plan for the term. Blocks are individually editable, so the model can change one row without touching the rest.',
      }),
      b('heading', { level: 2, text: 'Courses' }),
      b('table', {
        header: ['Course', 'Credits', 'Status', 'Due'],
        columns: [{ type: 'text' }, { type: 'text' }, { type: 'chip' }, { type: 'date' }],
        rows: [
          [
            { text: 'Linear algebra' },
            { text: '4' },
            { text: 'In progress', chip: { label: 'In progress', tone: 'accent' } },
            { text: '12 Dec' },
          ],
          [
            { text: 'Operating systems' },
            { text: '3' },
            { text: 'In progress', chip: { label: 'In progress', tone: 'accent' } },
            { text: '18 Dec' },
          ],
          [
            { text: 'Technical writing' },
            { text: '2' },
            { text: 'Done', chip: { label: 'Done', tone: 'success' } },
            { text: '02 Dec' },
          ],
        ],
      }),
      b('heading', { level: 2, text: 'This week' }),
      b('tasks', {
        items: [
          { text: 'Finish problem set 6', done: true },
          { text: 'Read ch. 24, scheduling', done: false },
          { text: 'Draft the writing assignment outline', done: false },
        ],
      }),
      b('heading', { level: 2, text: 'Hours per week' }),
      b('chart', {
        kind: 'bar',
        title: 'Study hours climb toward finals',
        data: [
          { label: 'Wk 9', value: 9 },
          { label: 'Wk 10', value: 11 },
          { label: 'Wk 11', value: 14 },
          { label: 'Wk 12', value: 18 },
        ],
      }),
    ],
  },
]

const id = randomUUID()
// Replace the agent's previous demo note so re-running never stacks duplicates.
await sql.query(`DELETE FROM notes WHERE user_id = $1 AND title = $2`, [USER_ID, TITLE])
await sql.query(
  `INSERT INTO notes (id, user_id, title, byline, doc, thread_id)
   VALUES ($1, $2, $3, $4, $5::jsonb, NULL)
   ON CONFLICT (id) DO NOTHING`,
  [id, USER_ID, TITLE, 'Agent Test · updated today', JSON.stringify(doc)],
)

const rows = await sql.query(`SELECT id, title FROM notes WHERE user_id = $1`, [USER_ID])
console.log('seeded note:', id)
console.log('notes owned by agent:', rows.length)

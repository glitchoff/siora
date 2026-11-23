/**
 * Seed one rich demo note for browser verification.
 * Usage: node scripts/seed-demo-note.mjs [userEmail]
 */
import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'

config({ path: ['.env.local', '.env'] })
const sql = neon(process.env.DATABASE_URL ?? process.env.NEON_DB_URL)

const email = process.argv[2]
const users = email
  ? await sql.query(`SELECT id, name, email FROM "user" WHERE email = $1 LIMIT 1`, [email])
  : await sql.query(`SELECT id, name, email FROM "user" ORDER BY created_at ASC LIMIT 1`)

const u = users[0]
if (!u) {
  console.error('No user found')
  process.exit(1)
}
console.log('seeding for', u.email)

const id = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}`

const doc = [
  {
    id: id('tab'),
    title: 'Tab 1',
    depth: 0,
    blocks: [
      { id: id('b'), type: 'text', text: 'Prepared for Abhay. Covers sections 24.1 to 24.6: language models, grammar, parsing, augmented grammars, real-language complications, and NLP tasks. **Ganbatte.**' },
      { id: id('b'), type: 'heading', level: 2, text: 'Chapter roadmap' },
      {
        id: id('b'),
        type: 'table',
        header: ['Section', 'Topic', 'Core idea'],
        columns: [{ type: 'text' }, { type: 'text' }, { type: 'text' }],
        rows: [
          [{ text: '24.1' }, { text: 'Language models' }, { text: 'Probability distributions over strings (bag-of-words, n-grams, POS tagging)' }],
          [{ text: '24.2' }, { text: 'Grammar' }, { text: 'PCFG: hierarchical phrase structure with probabilities' }],
          [{ text: '24.3' }, { text: 'Parsing' }, { text: 'Finding the parse tree (CYK, A*, beam search, dependency parsing)' }],
          [{ text: '24.4' }, { text: 'Augmented grammars' }, { text: 'Add features, head words, and semantics' }],
          [{ text: '24.5' }, { text: 'Complications' }, { text: 'Quantification, pragmatics, ambiguity, metonymy, disambiguation' }],
          [{ text: '24.6' }, { text: 'Tasks' }, { text: 'Speech recognition, TTS, translation, IE, IR, QA' }],
        ],
      },
      { id: id('b'), type: 'callout', tone: 'note', title: 'One-line theme', text: 'Natural language is ambiguous, vague, and not formally defined, so instead of true/false grammaticality we use **probabilities**.' },
      { id: id('b'), type: 'heading', level: 2, text: '1. Why Natural Language Is Hard' },
      { id: id('b'), type: 'text', text: 'Formal languages (first-order logic) have a grammar (syntax) and semantic rules. Natural languages differ because:' },
      {
        id: id('b'),
        type: 'list',
        ordered: false,
        items: [
          '**Judgments vary** between people and over time. "Not to be invited is sad" is fine, but people disagree on "To be not invited is sad."',
          '**Ambiguous:** "He saw her duck" (her pet waterfowl, or she dodged).',
          '**Vague:** "That\'s great!" does not say how great or what.',
          '**Symbol-to-object mapping is not fixed:** two uses of "Richard" in logic must refer to the same person; in English they may not.',
        ],
      },
      { id: id('b'), type: 'heading', level: 2, text: 'Progress by week' },
      {
        id: id('b'),
        type: 'chart',
        kind: 'bar',
        title: 'Flashcard recall rose sharply after day 3',
        data: [
          { label: 'Day 1', value: 11 },
          { label: 'Day 2', value: 16 },
          { label: 'Day 3', value: 19 },
          { label: 'Day 4', value: 31 },
          { label: 'Day 5', value: 34 },
        ],
        note: 'Self-scored, 37 cards, as of 23 Nov 2026.',
      },
      { id: id('b'), type: 'heading', level: 2, text: 'Revision path' },
      {
        id: id('b'),
        type: 'diagram',
        kind: 'flow',
        title: 'A four-day revision plan',
        nodes: [
          { id: 'n1', label: 'Read the roadmap', detail: '10 min' },
          { id: 'n2', label: 'Cards 1–18', detail: 'Day 1' },
          { id: 'n3', label: 'Cards 19–37', detail: 'Day 2' },
          { id: 'n4', label: 'Past-paper drill', detail: 'Day 3' },
        ],
      },
      { id: id('b'), type: 'heading', level: 2, text: 'Formula sheet' },
      { id: id('b'), type: 'latex', source: 'P(w_1 \\dots w_n) = \\prod_{i=1}^{n} P(w_i \\mid w_{i-1})', caption: 'Bigram approximation of a language model.' },
      { id: id('b'), type: 'heading', level: 2, text: 'Tasks' },
      {
        id: id('b'),
        type: 'tasks',
        items: [
          { text: 'Re-derive the CYK recurrence from memory', done: true },
          { text: 'Write 5 original ambiguity examples', done: false },
          { text: 'Do the 37 flashcards twice', done: false },
        ],
      },
    ],
  },
  {
    id: id('tab'),
    title: 'Glossary',
    depth: 0,
    blocks: [
      { id: id('b'), type: 'heading', level: 2, text: 'Key terms' },
      { id: id('b'), type: 'text', text: '**PCFG** — a context-free grammar where each rule carries a probability. **CYK** — bottom-up dynamic-programming parser for CNF grammars, O(n³).' },
    ],
  },
]

const rows = await sql.query(
  `INSERT INTO notes (user_id, title, byline, doc, revision)
   VALUES ($1, $2, $3, $4::jsonb, 1) RETURNING id`,
  [u.id, 'NLP Study Guide: AIMA Chapter 24', 'Prepared for Abhay — covers sections 24.1–24.6 of the chapter you uploaded.', JSON.stringify(doc)],
)

const noteId = rows[0].id
console.log('created note', noteId)

await sql.query(
  `INSERT INTO note_comments (note_id, user_id, block_id, anchor_text, author, body, sent_to_model)
   VALUES ($1, $2, $3, $4, 'user', $5, true)`,
  [noteId, u.id, doc[0].blocks[1].id, 'heading "Chapter roadmap"', '@Siora bruh edit it — use real latex man'],
)

console.log(`\nOpen: http://localhost:3000/notes/${noteId}`)

import { describe, expect, it } from 'vitest'
import { getAllModes } from '#/lib/modes/catalog'

/**
 * Runtime setup contract.
 *
 * One container per thread, shared by every agent in it, so setup runs inside
 * that container and is skipped on later turns via a marker. These tests pin
 * the parts that make that safe: an agent only declares setup it can honour,
 * and a skill it needs is one the seeder can actually produce.
 */

const agents = getAllModes()
const SEEDED_SKILLS = new Set([
  'pdf', 'pptx', 'docx', 'ppt-visual', 'frontend-design', 'data-visualization',
  'design-taste-frontend', 'animate-text', 'ux-heuristics', 'caveman',
  'writing-for-agents', 'unslop', 'caveman-compress', 'i-have-adhd',
  'antislop-copywriting', 'resume-tailor', 'ai-seo', 'seo-geo', 'teach',
  'wayfinder', 'prototype', 'brainstorming', 'grill-me', 'grilling',
  'grill-with-docs', 'writing-sql', 'deslop', 'latex-paper-en', 'latex-formatting',
  'newspaper-broadsheet', 'news-acquisition', 'x-phoenix-post-scorer',
])

describe('agent setup', () => {
  it('every agent that declares setup has the tool that runs it', () => {
    for (const m of agents) {
      if (!m.capabilities?.setup) continue
      expect(m.tools, `${m.id} declares setup but cannot run it`).toContain('sandbox_setup')
    }
  })

  it('setup only names skills the seeder can produce', () => {
    const unknown: string[] = []
    for (const m of agents) {
      for (const s of m.capabilities?.setup?.skills ?? []) {
        if (!SEEDED_SKILLS.has(s)) unknown.push(`${m.id} -> ${s}`)
      }
    }
    expect(unknown).toEqual([])
  })

  it('setup.skills is a subset of the skills the agent bundles', () => {
    // `capabilities.skills` is what it may load; `setup.skills` is what must
    // exist in R2 first. Asking for a skill it never loads is dead config.
    for (const m of agents) {
      const bundled = new Set(m.capabilities?.skills ?? [])
      for (const s of m.capabilities?.setup?.skills ?? []) {
        expect(bundled.has(s), `${m.id} requires setup for '${s}' but never bundles it`).toBe(true)
      }
    }
  })

  it('an agent with setup must actually be able to use the sandbox', () => {
    for (const m of agents) {
      if (!m.capabilities?.setup) continue
      expect(m.tools, m.id).toContain('sandbox_bash')
    }
  })

  it('no agent declares setup it does not need', () => {
    // Setup costs a turn. An empty object is a bug, not a no-op.
    for (const m of agents) {
      const s = m.capabilities?.setup
      if (!s) continue
      const total =
        (s.npm?.length ?? 0) + (s.pip?.length ?? 0) + (s.apt?.length ?? 0) + (s.skills?.length ?? 0)
      expect(total, `${m.id} declares an empty setup`).toBeGreaterThan(0)
    }
  })

  it('the image already covers the common stacks — no agent reinstalls them', () => {
    // Dockerfile ships node, python, ffmpeg, vercel, reportlab/pypdf/docx/pptx/
    // openpyxl/matplotlib/pandas. Re-declaring those is wasted container time.
    const inImage = new Set([
      'vercel', 'docx', 'pptxgenjs', 'reportlab', 'pypdf', 'pdfplumber',
      'python-docx', 'python-pptx', 'openpyxl', 'xlsxwriter', 'numpy', 'pandas',
      'matplotlib', 'scipy', 'scikit-learn', 'seaborn', 'statsmodels',
    ])
    const redundant: string[] = []
    for (const m of agents) {
      for (const pkg of m.capabilities?.setup?.npm ?? []) if (inImage.has(pkg)) redundant.push(`${m.id} npm ${pkg}`)
      for (const pkg of m.capabilities?.setup?.pip ?? []) if (inImage.has(pkg)) redundant.push(`${m.id} pip ${pkg}`)
    }
    expect(redundant).toEqual([])
  })
})

/**
 * Seed skill zips from GitHub into R2 — build/CI, run on its own job.
 *
 * For each catalog entry: clones the source repo with degit (just the current
 * default branch / latest commit, no `.git` folder), locates the skill folder
 * by matching SKILL.md frontmatter `name`, zips that folder root-first, and
 * uploads it to R2 at `skills/<repo>/<skillId>.zip` plus a
 * `skills/<repo>/<skillId>.md` sidecar of its SKILL.md. Already-seeded objects
 * are skipped (immutable).
 *
 * Run from repo root:
 *   tsx scripts/seed-skills.mjs
 *
 * Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME.
 * Flags: --bucket <name>   override bucket
 *        --force           re-upload even if the object already exists
 *        --skill <id>      seed only one skill
 *        --agent <id>      seed exactly the skills that agent declares
 *                          (`capabilities.setup.skills` + `capabilities.skills`)
 *        --agents          seed the union of what every agent declares
 *
 * `--agent` is the one that matters day to day: `sandbox_setup` verifies those
 * skills at run time, so seeding exactly them is what makes an agent's first
 * turn work. Seeding the whole catalog to run one agent is mostly wasted clones.
 */
import { config } from 'dotenv'
config({ path: '.env.local', quiet: true })
config({ path: '.env', quiet: true })

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { S3mini } from 's3mini'
import JSZip from 'jszip'
import matter from 'gray-matter'
import degit from 'degit'
import { SKILL_CATALOG, skillZipKey, skillMdKey } from '../src/lib/skills/catalog.ts'

const args = new Set(process.argv.slice(2))
const force = args.has('--force')

const bucketIdx = process.argv.indexOf('--bucket')
const bucket = bucketIdx >= 0 ? process.argv[bucketIdx + 1] : process.env.R2_BUCKET_NAME
const skillIdx = process.argv.indexOf('--skill')
const onlySkill = skillIdx >= 0 ? process.argv[skillIdx + 1] : undefined
const agentIdx = process.argv.indexOf('--agent')
const onlyAgent = agentIdx >= 0 ? process.argv[agentIdx + 1] : undefined
const allAgents = args.has('--agents')

function fatal(msg) {
  console.error(`[seed-skills] ✗ ${msg}`)
  process.exit(1)
}

const accountId = process.env.R2_ACCOUNT_ID
const accessKeyId = process.env.R2_ACCESS_KEY_ID
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
  fatal('Missing R2 env (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).')
}

/**
 * Which skills an agent needs seeded, read from the live catalog.
 *
 * `capabilities.setup.skills` is the authoritative list — those are the skills
 * `sandbox_setup` verifies at run time, so seeding exactly them is what makes an
 * agent's first turn work. `capabilities.skills` (what it may load) is the
 * fallback for agents that predate `setup`.
 *
 * The catalog is plain data with no runtime deps, which is why this can import
 * it directly under tsx.
 */
async function resolveAgentSkills(agentId) {
  const { getModeConfig } = await import('../src/lib/modes/catalog.ts')
  const agent = getModeConfig(agentId)
  if (!agent) fatal(`Unknown agent '${agentId}'. Known: run --agents to list.`)
  const caps = agent.capabilities ?? {}
  const needed = new Set([...(caps.setup?.skills ?? []), ...(caps.skills ?? [])])
  if (needed.size === 0) {
    console.log(`[seed-skills] ${agentId} needs no seeded skills.`)
    return []
  }
  return [...needed]
}

let agentSkillFilter = null
if (onlyAgent) {
  agentSkillFilter = new Set(await resolveAgentSkills(onlyAgent))
  console.log(`[seed-skills] agent '${onlyAgent}' needs: ${[...agentSkillFilter].join(', ')}`)
} else if (allAgents) {
  const { getAllModes } = await import('../src/lib/modes/catalog.ts')
  agentSkillFilter = new Set()
  for (const m of getAllModes()) {
    const caps = m.capabilities ?? {}
    for (const s of caps.setup?.skills ?? []) agentSkillFilter.add(s)
    for (const s of caps.skills ?? []) agentSkillFilter.add(s)
  }
  console.log(
    `[seed-skills] all agents need ${agentSkillFilter.size} skill(s): ${[...agentSkillFilter].join(', ')}`,
  )
}

const s3 = new S3mini({
  accessKeyId,
  secretAccessKey,
  endpoint: `https://${accountId}.r2.cloudflarestorage.com/${bucket}`,
  region: 'auto',
})

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

/** Locate a SKILL.md whose frontmatter `name` matches skillId (prefer shallowest). */
async function findSkillDir(repoDir, skillId) {
  const matches = []
  for (const file of walk(repoDir)) {
    if (!/SKILL\.md$/i.test(path.basename(file))) continue
    const text = fs.readFileSync(file, 'utf8')
    try {
      const fm = matter(text).data
      if (String(fm.name ?? '').trim().toLowerCase() === skillId) matches.push(file)
    } catch {
      /* not yaml frontmatter — skip */
    }
  }
  if (matches.length === 0) return null
  matches.sort((a, b) => a.split(/[\\/]/).length - b.split(/[\\/]/).length)
  return path.dirname(matches[0])
}

/** Zip a skill folder root-first and upload it plus its SKILL.md sidecar. */
async function packageAndUpload(skill, dir) {
  const out = new JSZip()
  const files = walk(dir)
  for (const file of files) {
    const rel = path.relative(dir, file).split(path.sep).join('/')
    out.file(rel, fs.readFileSync(file))
  }
  const skillZip = await out.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  console.log(`  · packaged ${files.length} files (${skillZip.length} bytes)`)

  const putRes = await s3.putObject(skillZipKey(skill), skillZip, 'application/zip')
  if (!putRes.ok) fatal(`Upload ${skillZipKey(skill)} failed: HTTP ${putRes.status}`)
  console.log(`  · uploaded ${skillZipKey(skill)}`)

  // Bare SKILL.md sidecar so load_skill can return instructions instantly
  // while the full folder is extracted into the sandbox in parallel.
  const mdPath = path.join(dir, 'SKILL.md')
  if (fs.existsSync(mdPath)) {
    const mdRes = await s3.putObject(
      skillMdKey(skill),
      fs.readFileSync(mdPath, 'utf8'),
      'text/markdown; charset=utf-8',
    )
    if (!mdRes.ok) fatal(`Upload ${skillMdKey(skill)} failed: HTTP ${mdRes.status}`)
    console.log(`  · uploaded ${skillMdKey(skill)}`)
  }

  console.log('  · done')
}

async function seedSkill(skill) {
  console.log(`[seed-skills] → ${skill.skillId} (${skill.repo})`)

  if (onlySkill && skill.skillId !== onlySkill) return
  // --agent / --agents: seed exactly what an agent's setup declares.
  if (agentSkillFilter && !agentSkillFilter.has(skill.skillId)) return
  if (!force && (await s3.objectExists(skillZipKey(skill)))) {
    console.log(`  · already seeded, skipping (${skillZipKey(skill)})`)
    return
  }

  // A repo-local skill (authored here, shipped with an agent) is zipped
  // directly — there is no upstream to clone. `repo` still namespaces the R2 key.
  if (skill.sourceDir) {
    const localDir = path.resolve(skill.sourceDir)
    if (!fs.existsSync(localDir)) fatal(`sourceDir not found: ${skill.sourceDir}`)
    const md = path.join(localDir, 'SKILL.md')
    if (!fs.existsSync(md)) fatal(`No SKILL.md in ${skill.sourceDir}`)
    const fm = matter(fs.readFileSync(md, 'utf8')).data
    if (String(fm.name ?? '').trim().toLowerCase() !== skill.skillId) {
      fatal(`${skill.sourceDir}/SKILL.md has name '${fm.name}', expected '${skill.skillId}'`)
    }
    await packageAndUpload(skill, localDir)
    return
  }

  // Clone the pinned commit when the catalog names one, otherwise the latest
  // default-branch commit, no .git folder.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-'))
  try {
    const source = skill.ref ? `${skill.repo}#${skill.ref}` : skill.repo
    const emitter = degit(source, { force: true, cache: false })
    await emitter.clone(tmp)

    const dir = await findSkillDir(tmp, skill.skillId)
    if (dir === null) fatal(`No SKILL.md with name '${skill.skillId}' found in ${skill.repo}`)

    await packageAndUpload(skill, dir)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

for (const skill of SKILL_CATALOG) {
  await seedSkill(skill)
}
console.log('[seed-skills] complete')
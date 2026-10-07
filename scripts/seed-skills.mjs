/**
 * Seed skill zips from GitHub into R2 — build/CI, run on its own job.
 *
 * For each catalog entry: pins the source repo's default-branch head SHA,
 * downloads the whole-repo zip from codeload, locates the skill folder by
 * matching SKILL.md frontmatter `name`, re-zips that folder root-first, and
 * uploads it to R2 at `skills/<repo>/<skillId>.zip` (plus a `.md` sidecar for
 * instruction-only skills). Already-seeded objects are skipped (immutable).
 *
 * Run from repo root:
 *   tsx scripts/seed-skills.mjs
 *
 * Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME.
 * Flags: --bucket <name>   override bucket
 *        --force           re-upload even if the object already exists
 *        --skill <id>      seed only one skill
 */
import { S3mini } from 's3mini'
import JSZip from 'jszip'
import matter from 'gray-matter'
import { SKILL_CATALOG, skillZipKey, skillMdKey } from '../src/lib/skills/catalog.ts'

const args = new Set(process.argv.slice(2))
const force = args.has('--force')

const bucketIdx = process.argv.indexOf('--bucket')
const bucket = bucketIdx >= 0 ? process.argv[bucketIdx + 1] : process.env.R2_BUCKET_NAME
const skillIdx = process.argv.indexOf('--skill')
const onlySkill = skillIdx >= 0 ? process.argv[skillIdx + 1] : undefined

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

const s3 = new S3mini({
  accessKeyId,
  secretAccessKey,
  endpoint: `https://${accountId}.r2.cloudflarestorage.com/${bucket}`,
  region: 'auto',
})

async function defaultBranchSha(repo) {
  const meta = await (await fetch(`https://api.github.com/repos/${repo}`)).json()
  if (!meta.default_branch) fatal(`Cannot resolve default branch for ${repo}: ${meta.message ?? '?'}`)
  const head = await (
    await fetch(`https://api.github.com/repos/${repo}/commits/${meta.default_branch}`)
  ).json()
  if (!head.sha) fatal(`Cannot resolve head SHA for ${repo}`)
  return head.sha
}

/** Find a SKILL.md entry whose frontmatter `name` matches skillId. */
async function findSkillFolder(zip, skillId) {
  const matches = []
  for (const rel of Object.keys(zip.files)) {
    if (!/SKILL\.md$/i.test(rel)) continue
    const file = zip.file(rel)
    if (!file || file.dir) continue
    const text = await file.async('string')
    try {
      const fm = matter(text).data
      if (String(fm.name ?? '').trim().toLowerCase() === skillId) matches.push(rel)
    } catch {
      /* not yaml frontmatter — skip */
    }
  }
  if (matches.length === 0) return null
  // Prefer the shallowest (closest to the skill root) match.
  matches.sort((a, b) => a.split('/').length - b.split('/').length)
  const dir = matches[0].split('/').slice(0, -1).join('/')
  return dir || ''
}

async function seedSkill(skill) {
  console.log(`[seed-skills] → ${skill.skillId} (${skill.repo})`)

  if (onlySkill && skill.skillId !== onlySkill) return
  if (!force && (await s3.objectExists(skillZipKey(skill)))) {
    console.log(`  · already seeded, skipping (${skillZipKey(skill)})`)
    return
  }

  const sha = await defaultBranchSha(skill.repo)
  console.log(`  · pinned ${skill.repo} @ ${sha.slice(0, 7)}`)

  const res = await fetch(`https://codeload.github.com/${skill.repo}/zip/${sha}`)
  if (!res.ok) fatal(`Download failed for ${skill.repo}: HTTP ${res.status}`)
  const zip = await JSZip.loadAsync(new Uint8Array(await res.arrayBuffer()))

  const dir = await findSkillFolder(zip, skill.skillId)
  if (dir === null) fatal(`No SKILL.md with name '${skill.skillId}' found in ${skill.repo}`)

  // Rebuild the skill as its own zip with the folder contents at the root.
  const out = new JSZip()
  const prefix = dir ? `${dir}/` : ''
  for (const rel of Object.keys(zip.files)) {
    if (!rel.startsWith(prefix) || rel === prefix) continue
    const file = zip.file(rel)
    if (!file) continue
    if (file.dir) {
      out.folder(rel.slice(prefix.length))
      continue
    }
    out.file(rel.slice(prefix.length), await file.async('uint8array'))
  }
  const skillZip = await out.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  console.log(`  · packaged ${Object.keys(zip.files).filter((r) => r.startsWith(prefix) && !zip.files[r].dir).length} files (${skillZip.length} bytes)`)

  const putRes = await s3.putObject(skillZipKey(skill), skillZip, 'application/zip')
  if (!putRes.ok) fatal(`Upload ${skillZipKey(skill)} failed: HTTP ${putRes.status}`)
  console.log(`  · uploaded ${skillZipKey(skill)}`)

  // Instruction-only skills also get a bare SKILL.md sidecar for fast loads.
  if (skill.instructionOnly) {
    const mdFile = zip.file(`${prefix}SKILL.md`)
    if (mdFile) {
      const md = await mdFile.async('string')
      const mdRes = await s3.putObject(skillMdKey(skill), md, 'text/markdown; charset=utf-8')
      if (!mdRes.ok) fatal(`Upload ${skillMdKey(skill)} failed: HTTP ${mdRes.status}`)
      console.log(`  · uploaded ${skillMdKey(skill)}`)
    }
  }

  console.log(`  · done`)
}

for (const skill of SKILL_CATALOG) {
  await seedSkill(skill)
}
console.log('[seed-skills] complete')
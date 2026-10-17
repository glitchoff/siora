/**
 * upload-config.ts — pure, client-safe upload constraints.
 * No server-only imports (no db, no r2, no aws-sdk).
 * Ported verbatim from siora-chat.
 */

export const UPLOAD_MAX_BYTES = 15 * 1024 * 1024
export const UPLOAD_ALLOWED_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/markdown',
  'video/mp4', 'video/webm', 'video/quicktime',
  'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/flac', 'audio/aac',
  'text/plain', 'text/x-python', 'application/json', 'text/javascript', 'text/typescript',
  'text/tab-separated-values', 'text/x-log', 'text/x-logfile',
  'application/zip', 'application/x-zip-compressed', 'application/x-tar', 'application/gzip',
  'text/html', 'text/css', 'application/xml', 'text/yaml',
  'text/x-c', 'text/x-c++', 'text/x-java', 'text/x-go', 'text/x-rust',
  'text/x-ruby', 'text/x-php', 'text/x-shellscript', 'text/x-swift',
  'text/x-kotlin', 'text/x-dart', 'application/sql', 'application/toml',
  'text/x-vue', 'text/x-svelte', 'text/x-scss', 'text/x-less',
  'text/x-perl', 'text/x-lua', 'text/x-r', 'text/x-cmake', 'text/x-gradle',
  'text/x-java-properties', 'text/x-handlebars', 'text/x-ini',
]

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv', tsv: 'text/tab-separated-values',
  md: 'text/markdown', txt: 'text/plain',
  json: 'application/json',
  js: 'text/javascript', ts: 'text/typescript', tsx: 'text/typescript', jsx: 'text/javascript',
  py: 'text/x-python', ipynb: 'application/json',
  log: 'text/x-log',
  zip: 'application/zip', tar: 'application/x-tar', gz: 'application/gzip',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac',
  css: 'text/css', html: 'text/html', xml: 'application/xml', yaml: 'text/yaml', yml: 'text/yaml',
  c: 'text/x-c', h: 'text/x-c', cpp: 'text/x-c++', cc: 'text/x-c++', cxx: 'text/x-c++',
  hpp: 'text/x-c++', hh: 'text/x-c++',
  java: 'text/x-java', go: 'text/x-go', rs: 'text/x-rust', rb: 'text/x-ruby', php: 'text/x-php',
  sh: 'text/x-shellscript', bash: 'text/x-shellscript',
  swift: 'text/x-swift', kt: 'text/x-kotlin', dart: 'text/x-dart',
  sql: 'application/sql', toml: 'application/toml',
  vue: 'text/x-vue', svelte: 'text/x-svelte',
  scss: 'text/x-scss', less: 'text/x-less',
  pl: 'text/x-perl', lua: 'text/x-lua', r: 'text/x-r',
  mjs: 'text/javascript', cjs: 'text/javascript',
  cmake: 'text/x-cmake', gradle: 'text/x-gradle', properties: 'text/x-java-properties',
  hbs: 'text/x-handlebars', ini: 'text/x-ini', conf: 'text/x-ini',
}

/** Derive a sane MIME type from the filename extension, falling back to the provided type. */
export function normalizeMimeType(fileName: string, provided?: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  const fromExt = EXT_TO_MIME[ext]
  if (fromExt) return fromExt
  if (provided && provided.trim() !== '' && provided !== 'application/octet-stream') {
    return provided
  }
  return 'application/octet-stream'
}
export const UPLOAD_ALLOWED_EXTENSIONS =
  'image/jpeg,image/png,image/gif,image/webp,image/avif,.pdf,.docx,.pptx,.csv,.tsv,.xls,.xlsx,.mp4,.webm,.mov,.mp3,.wav,.ogg,.m4a,.flac,.aac,.js,.ts,.tsx,.jsx,.py,.ipynb,.json,.txt,.md,.css,.html,.xml,.yaml,.yml,.log,.zip,.tar,.gz,.c,.h,.cpp,.cc,.cxx,.hpp,.hh,.java,.go,.rs,.rb,.php,.sh,.bash,.swift,.kt,.dart,.sql,.toml,.vue,.svelte,.scss,.less,.pl,.lua,.r,.mjs,.cjs,.cmake,.gradle,.properties,.hbs,.ini,.conf'
export const UPLOAD_PRESIGN_EXPIRES_IN = 15 * 60
export const UPLOAD_FEATURE = 'file_upload'
/**
 * Per-day upload cap for FREE-plan users (5/day — picked as a sane product
 * default; Pro/PAYG-credit holders bypass the cap). Callers treat -1 as
 * unlimited in API responses so JSON stays finite.
 */
export const FREE_UPLOAD_DAILY_LIMIT = 5

export function validateUploadFile(
  fileType: string,
  fileSize: number,
  maxBytes?: number,
): string | null {
  if (!UPLOAD_ALLOWED_TYPES.includes(fileType)) {
    return `File type "${fileType}" is not supported.`
  }
  const limit = maxBytes ?? UPLOAD_MAX_BYTES
  if (fileSize > limit) {
    return `File is too large (${(fileSize / 1024 / 1024).toFixed(1)} MB). Maximum is ${limit / 1024 / 1024} MB.`
  }
  return null
}

const ALLOWED_EXT_SET = new Set<string>(UPLOAD_ALLOWED_EXTENSIONS.split(',').map((s) => s.trim()))

export function isAllowedFile(fileName: string, fileType: string): boolean {
  if (UPLOAD_ALLOWED_TYPES.includes(fileType)) return true
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  return ALLOWED_EXT_SET.has(`.${ext}`)
}
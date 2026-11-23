/**
 * Screenshot a page AS THE AGENT ACCOUNT, using the saved login key.
 *
 * Headless Edge cannot set cookies via CLI flags, so this drives the page with
 * a tiny CDP session: set the cookie, navigate, wait, capture.
 *
 *   node scripts/agent-shot.mjs <path> <outfile> [width] [height]
 *
 * e.g. node scripts/agent-shot.mjs /notes/<id>?embed=1 _shots/editor.png
 */
import { config } from 'dotenv'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

config({ path: ['.env.local', '.env'] })

const [, , path = '/chats', out = '_shots/shot.png', w = '1100', h = '820'] = process.argv
const base = process.env.AGENT_BASE ?? 'http://localhost:3000'

const file = readFileSync(join(process.cwd(), '.env.agent'), 'utf8')
const raw = /^AGENT_COOKIE=(.+)$/m.exec(file)?.[1]
if (!raw) {
  console.error('no AGENT_COOKIE in .env.agent — run: node scripts/agent-login.mjs')
  process.exit(1)
}
const [name, ...rest] = raw.split('=')
const value = decodeURIComponent(rest.join('='))

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const port = 9333
const proc = spawn(edge, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  `--remote-debugging-port=${port}`,
  `--window-size=${w},${h}`,
  'about:blank',
])

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Wait for the debugger endpoint.
let target
for (let i = 0; i < 40; i++) {
  await sleep(250)
  try {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())
    target = list.find((t) => t.type === 'page')
    if (target) break
  } catch {}
}
if (!target) {
  proc.kill()
  console.error('could not attach to Edge')
  process.exit(1)
}

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))

let id = 0
const pending = new Map()
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg.result ?? msg.error)
    pending.delete(msg.id)
  }
}
const send = (method, params = {}) =>
  new Promise((r) => {
    const n = ++id
    pending.set(n, r)
    ws.send(JSON.stringify({ id: n, method, params }))
  })

const { hostname } = new URL(base)

await send('Network.enable')
await send('Network.setCookie', {
  name,
  value,
  domain: hostname,
  path: '/',
  httpOnly: true,
  sameSite: 'Lax',
})

await send('Page.enable')
await send('Page.navigate', { url: base + path })
await sleep(6000)

const { data } = await send('Page.captureScreenshot', { format: 'png' })
writeFileSync(out, Buffer.from(data, 'base64'))
console.log('saved', out)

ws.close()
proc.kill()

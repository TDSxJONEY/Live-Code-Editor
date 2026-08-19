/**
 * Acceptance checks from the PRD, driven over the real WebSocket protocol.
 *
 *   1. npm run dev        (or: npm start, after npm run build)
 *   2. npm run acceptance
 *
 * These use the same y-websocket client the browser uses, so they exercise the
 * live server rather than a mock. Requires Node 22+ for the global WebSocket.
 */
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'

const PORT = process.env.PORT ?? '1234'
const BASE = `http://localhost:${PORT}`
const WS = `ws://localhost:${PORT}/collab`

let failures = 0
const check = (passed, label) => {
  console.log(`  ${passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  ${label}`)
  if (!passed) failures++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function connect(docId) {
  const doc = new Y.Doc()
  const provider = new WebsocketProvider(WS, docId, doc, {
    WebSocketPolyfill: WebSocket,
    params: { clientId: String(doc.clientID) },
  })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out connecting to ${docId}`)), 10_000)
    provider.on('sync', (synced) => {
      if (synced) {
        clearTimeout(timer)
        resolve({ doc, provider })
      }
    })
  })
}

const body = (doc) => doc.getXmlFragment('content').toJSON()

function addParagraph(doc, text) {
  const el = new Y.XmlElement('paragraph')
  el.insert(0, [new Y.XmlText(text)])
  const frag = doc.getXmlFragment('content')
  frag.insert(frag.length, [el])
}

const names = (provider) =>
  [...provider.awareness.getStates().values()]
    .map((s) => s.user?.name)
    .filter(Boolean)
    .sort()

// ---------------------------------------------------------------------------

const health = await fetch(`${BASE}/api/health`).catch(() => null)
if (!health?.ok) {
  console.error(`\nCannot reach the server at ${BASE}. Start it with "npm run dev" first.\n`)
  process.exit(1)
}
console.log(`\nLiveDoc acceptance — server at ${BASE} (storage: ${(await health.json()).storage})\n`)

// --- Test 1: create ---------------------------------------------------------
const created = await (await fetch(`${BASE}/api/documents`, { method: 'POST' })).json()
check(/^[0-9a-f]{8}$/.test(created.id), `Test 1  document created (/livedoc/${created.id})`)

// --- Tests 3, 4, 9: join, live edit, title ---------------------------------
const A = await connect(created.id)
addParagraph(A.doc, 'Hello World')
A.doc.getText('title').insert(0, 'My Project Notes')
await sleep(300)

const B = await connect(created.id)
await sleep(400)
check(body(B.doc).includes('Hello World'), 'Test 3  second client sees the same document')
check(B.doc.getText('title').toString() === 'My Project Notes', 'Test 9  title syncs on join')

addParagraph(B.doc, 'Hello Joney!')
await sleep(400)
check(body(A.doc).includes('Hello Joney!'), 'Test 4  edits appear live, with no refresh')

// --- Test 5: concurrent editing --------------------------------------------
addParagraph(A.doc, 'Written by A')
addParagraph(B.doc, 'Written by B')
await sleep(700)
check(body(A.doc) === body(B.doc), 'Test 5  both clients converge on the same state')
check(
  body(A.doc).includes('Written by A') && body(A.doc).includes('Written by B'),
  'Test 5  neither client\'s changes are lost',
)

// --- Tests 6, 7: presence ---------------------------------------------------
A.provider.awareness.setLocalStateField('user', { id: 'a', name: 'Rahul', color: '#2563eb' })
B.provider.awareness.setLocalStateField('user', { id: 'b', name: 'Joney', color: '#16a34a' })
await sleep(400)
check(names(A.provider).join(', ') === 'Joney, Rahul', 'Test 6  awareness carries every user')

B.provider.destroy()
await sleep(700)
check(names(A.provider).join(', ') === 'Rahul', 'Test 7  a departing user disappears promptly')

// --- Test 8 / persistence ---------------------------------------------------
// Dropping the last connection makes the server flush the snapshot and evict the
// room from memory, so reconnecting reloads it from storage — the same code path
// a server restart takes.
const snapshot = body(A.doc)
A.provider.destroy()
await sleep(2_800) // the debounced save is 2s

const C = await connect(created.id)
await sleep(500)
check(body(C.doc) === snapshot, 'Test 8  document is restored from storage on reconnect')
check(C.doc.getText('title').toString() === 'My Project Notes', 'Test 8  title is restored too')

const meta = await (await fetch(`${BASE}/api/documents/${created.id}`)).json()
check(meta.title === 'My Project Notes', 'Test 9  title is persisted for the document listing')
C.provider.destroy()

// --- Unknown documents ------------------------------------------------------
const missing = await fetch(`${BASE}/api/documents/deadbeef`)
check(missing.status === 404, 'Unknown document id returns 404')

const ghostDoc = new Y.Doc()
const ghost = new WebsocketProvider(WS, 'deadbeef', ghostDoc, { WebSocketPolyfill: WebSocket })
const opened = await new Promise((resolve) => {
  const timer = setTimeout(() => resolve(false), 2_500)
  ghost.on('status', ({ status }) => {
    if (status === 'connected') {
      clearTimeout(timer)
      resolve(true)
    }
  })
})
check(!opened, 'Unknown document id cannot open a collaboration room')
ghost.destroy()

console.log(
  failures === 0
    ? '\n\x1b[32mAll acceptance checks passed.\x1b[0m\n'
    : `\n\x1b[31m${failures} check(s) failed.\x1b[0m\n`,
)
process.exit(failures > 0 ? 1 : 0)

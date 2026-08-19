import 'dotenv/config'
import http from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import express from 'express'
import { WebSocketServer } from 'ws'
import { setupWSConnection } from '@y/websocket-server/utils'
import { createStorage, DEFAULT_TITLE } from './storage.js'
import { generateDocumentId, isValidDocumentId } from './ids.js'
import { registerPersistence } from './persistence.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 1234)

/** Clients connect to ws://host/collab/<docId>. */
const WS_PATH_PREFIX = '/collab/'

const storage = await createStorage()
const persistence = registerPersistence(storage)

const app = express()
app.use(express.json())

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, storage: storage.kind })
})

app.post('/api/documents', async (_req, res) => {
  try {
    const id = generateDocumentId()
    const doc = await storage.create(id, DEFAULT_TITLE)
    res.status(201).json(doc)
  } catch (err) {
    console.error('[api] create failed', err)
    res.status(500).json({ error: 'Could not create document' })
  }
})

app.get('/api/documents/:id', async (req, res) => {
  const { id } = req.params
  if (!isValidDocumentId(id)) {
    res.status(404).json({ error: 'Document not found' })
    return
  }
  try {
    const doc = await storage.get(id)
    if (!doc) {
      res.status(404).json({ error: 'Document not found' })
      return
    }
    res.json(doc)
  } catch (err) {
    console.error('[api] lookup failed', err)
    res.status(500).json({ error: 'Could not load document' })
  }
})

// In production the built client is served from the same origin, so there is no
// CORS surface and the WebSocket URL is always derivable from window.location.
const clientDist = join(__dirname, '..', '..', 'client', 'dist')
if (existsSync(clientDist)) {
  app.use(express.static(clientDist))
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(join(clientDist, 'index.html'))
  })
}

const server = http.createServer(app)

// noServer: the upgrade is handled manually so an unknown document ID can be
// rejected *before* a room is ever created. Without this gate, connecting to any
// URL would spin up a live Y.Doc and quietly defeat the 404 behaviour.
const wss = new WebSocketServer({ noServer: true })

server.on('upgrade', (req, socket, head) => {
  void (async () => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

    if (!url.pathname.startsWith(WS_PATH_PREFIX)) {
      socket.destroy()
      return
    }

    const docId = decodeURIComponent(url.pathname.slice(WS_PATH_PREFIX.length))

    try {
      if (!isValidDocumentId(docId) || !(await storage.exists(docId))) {
        socket.end('HTTP/1.1 404 Not Found\r\n\r\n')
        return
      }

      // Hydrate the room from storage *before* the connection is wired up, so the
      // very first sync message already carries the stored document.
      await persistence.ensureLoaded(docId)
    } catch (err) {
      console.error('[ws] upgrade failed', err)
      socket.end('HTTP/1.1 500 Internal Server Error\r\n\r\n')
      return
    }

    // The client may have given up during the awaits above.
    if (socket.destroyed) return

    // Each client announces its own Yjs clientID so its presence can be removed
    // the moment it disconnects. See persistence.dropClient() for why the
    // library's own bookkeeping cannot be relied on here.
    const announced = Number(url.searchParams.get('clientId'))
    const clientId = Number.isSafeInteger(announced) && announced > 0 ? announced : null

    wss.handleUpgrade(req, socket, head, (conn) => {
      setupWSConnection(conn, req, { docName: docId })
      console.log(`[ws] join  ${docId} (${persistence.connectionCount(docId)} here)`)

      conn.on('close', () => {
        if (clientId !== null) persistence.dropClient(docId, clientId)
        console.log(`[ws] leave ${docId} (${persistence.connectionCount(docId)} left)`)
      })
    })
  })()
})

server.listen(PORT, () => {
  console.log(`[livedoc] http    → http://localhost:${PORT}`)
  console.log(`[livedoc] ws      → ws://localhost:${PORT}${WS_PATH_PREFIX}<docId>`)
  console.log(`[livedoc] storage → ${storage.kind}`)
})

let shuttingDown = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`\n[livedoc] ${signal} — flushing documents…`)
    void (async () => {
      try {
        await persistence.flushAll()
        await storage.close()
      } catch (err) {
        console.error('[livedoc] shutdown error', err)
      }
      server.close(() => process.exit(0))
      // Open WebSockets keep the server alive; don't wait forever on them.
      setTimeout(() => process.exit(0), 3_000).unref()
    })()
  })
}

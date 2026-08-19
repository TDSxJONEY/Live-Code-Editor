import * as Y from 'yjs'
import { removeAwarenessStates } from 'y-protocols/awareness'
import {
  setPersistence,
  setContentInitializor,
  getYDoc,
  docs,
  type WSSharedDoc,
} from '@y/websocket-server/utils'
import type { Storage } from './storage.js'
import { DEFAULT_TITLE } from './storage.js'

/** Wait this long after the last edit before writing a snapshot. */
const SAVE_DEBOUNCE_MS = 2_000

/**
 * The title lives in the same Y.Doc as the body (as a Y.Text under this key), so it
 * rides the same CRDT and needs no separate channel. The server only reads it, to
 * keep the storage row's title column in sync for the REST metadata endpoint.
 */
export const TITLE_KEY = 'title'

type Timer = ReturnType<typeof setTimeout>

interface Pending {
  timer: Timer
  /** Identity check: a room can be torn down and recreated under the same name. */
  ydoc: Y.Doc
}

export function registerPersistence(storage: Storage) {
  const pending = new Map<string, Pending>()
  /** In-flight writes, so shutdown can await them rather than cutting them off. */
  const inFlight = new Set<Promise<void>>()

  function readTitle(ydoc: Y.Doc): string {
    const title = ydoc.getText(TITLE_KEY).toString().trim()
    return title.length > 0 ? title.slice(0, 300) : DEFAULT_TITLE
  }

  function cancel(docName: string): void {
    const p = pending.get(docName)
    if (p) {
      clearTimeout(p.timer)
      pending.delete(docName)
    }
  }

  function save(docName: string, ydoc: Y.Doc): Promise<void> {
    const p = storage
      .saveState(docName, readTitle(ydoc), Y.encodeStateAsUpdate(ydoc))
      .catch((err) => console.error(`[persistence] failed to save "${docName}"`, err))
      .finally(() => inFlight.delete(p))
    inFlight.add(p)
    return p
  }

  function schedule(docName: string, ydoc: Y.Doc): void {
    cancel(docName)
    pending.set(docName, {
      ydoc,
      timer: setTimeout(() => {
        pending.delete(docName)
        void save(docName, ydoc)
      }, SAVE_DEBOUNCE_MS),
    })
  }

  /**
   * Runs inside the WSSharedDoc constructor, and the promise it returns is stored on
   * `doc.whenInitialized`. That is the only awaitable hook this library offers:
   * `setPersistence().bindState` is invoked without being awaited, so a connection
   * set up immediately after would send sync step 1 against a still-empty document.
   * Loading here — and awaiting `whenInitialized` before the first connection — is
   * what guarantees a joining client receives the stored content in its first sync.
   */
  setContentInitializor(async (ydoc: Y.Doc) => {
    const docName = (ydoc as WSSharedDoc).name
    try {
      const state = await storage.loadState(docName)
      if (state && state.byteLength > 0) Y.applyUpdate(ydoc, state)
    } catch (err) {
      console.error(`[persistence] failed to load "${docName}"`, err)
    }
    // Registered after loading so hydration itself does not trigger a redundant write.
    ydoc.on('update', () => schedule(docName, ydoc))
    ydoc.on('destroy', () => {
      // Only cancel if the queued save belongs to *this* doc instance; a new room
      // may already have been created under the same name.
      if (pending.get(docName)?.ydoc === ydoc) cancel(docName)
    })
  })

  setPersistence({
    // Loading happens in the content initializor above; this hook cannot be awaited.
    bindState: () => {},
    /** Called when the last client leaves the room, just before the doc is destroyed. */
    writeState: async (docName: string, ydoc: WSSharedDoc) => {
      cancel(docName)
      await save(docName, ydoc)
    },
    provider: null,
  })

  return {
    /**
     * Create the room and wait for its stored content, before any client is wired to it.
     */
    async ensureLoaded(docId: string): Promise<WSSharedDoc> {
      const doc = getYDoc(docId)
      await doc.whenInitialized
      return doc
    },

    /** Flush everything still queued, for a clean SIGINT/SIGTERM. */
    async flushAll(): Promise<void> {
      for (const [docName, entry] of [...pending]) {
        cancel(docName)
        void save(docName, entry.ydoc)
      }
      await Promise.allSettled([...inFlight])
    },

    /** Rooms currently held in memory. */
    get openRooms(): number {
      return docs.size
    },

    /** Live connections in a room, for logging. */
    connectionCount(docId: string): number {
      return docs.get(docId)?.conns.size ?? 0
    },

    /**
     * Drop a departed client's presence immediately.
     *
     * The library tries to do this itself in closeConn(), but it attributes an
     * awareness clientID to whichever connection first *added* it — and every
     * y-websocket client re-broadcasts remote awareness it receives (its update
     * handler ignores the origin). So a peer's ID routinely gets attributed to
     * someone else's connection, that connection's controlled set is empty on
     * close, and the departed user lingers in everyone's presence list until the
     * 30s awareness timeout expires.
     *
     * Each client announces its own clientID as a query parameter, which makes
     * ownership unambiguous and lets us remove exactly the right state.
     */
    dropClient(docId: string, clientId: number): void {
      const doc = docs.get(docId)
      if (!doc) return
      removeAwarenessStates(doc.awareness, [clientId], null)
    },
  }
}

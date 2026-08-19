import { useEffect, useState } from 'react'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { collabUrl } from '../lib/api'
import type { LocalUser } from '../lib/user'

export type ConnectionStatus = 'connecting' | 'connected' | 'synced' | 'offline'

export interface PresentUser {
  clientId: number
  id: string
  name: string
  color: string
  isSelf: boolean
}

export interface Session {
  ydoc: Y.Doc
  provider: WebsocketProvider
}

export interface Collaboration {
  session: Session | null
  status: ConnectionStatus
  users: PresentUser[]
}

/**
 * Owns the Y.Doc and the WebSocket provider for one document.
 *
 * The session is created *inside* an effect and held in state rather than in a
 * useMemo. Under StrictMode React runs the effect, tears it down, then runs it
 * again against the same component instance — so a memoised doc/provider would be
 * destroyed and then reused, leaving a dead socket and an editor bound to a
 * destroyed doc. Creating it in the effect means the second pass builds a fresh one.
 *
 * Consumers render a loading state while `session` is null, which lasts one tick.
 */
export function useCollaboration(documentId: string, user: LocalUser): Collaboration {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [users, setUsers] = useState<PresentUser[]>([])

  // 1. Lifetime of the shared document.
  useEffect(() => {
    const ydoc = new Y.Doc()
    const provider = new WebsocketProvider(collabUrl(), documentId, ydoc, {
      // connect: false so the awareness identity is set before the first sync,
      // otherwise peers briefly see an unnamed ghost user.
      connect: false,
      // Announce our clientID so the server can drop our presence the instant this
      // socket closes, rather than leaving a ghost user until awareness times out.
      params: { clientId: String(ydoc.clientID) },
    })

    setStatus('connecting')
    setUsers([])
    setSession({ ydoc, provider })

    return () => {
      provider.destroy() // closes the socket and clears our awareness state
      ydoc.destroy()
      setSession(null)
    }
  }, [documentId])

  // 2. Status and presence subscriptions, plus the actual connect.
  useEffect(() => {
    if (!session) return
    const { provider } = session
    const { awareness } = provider

    const readPresence = () => {
      const present: PresentUser[] = []
      for (const [clientId, state] of awareness.getStates()) {
        const info = (state as { user?: Partial<PresentUser> } | undefined)?.user
        // Identity is keyed on the Yjs clientId, which is always present. `id` is
        // only carried for reference — requiring it here would empty the list any
        // time an extension rewrites the `user` field with a narrower shape.
        if (!info?.name) continue
        present.push({
          clientId,
          id: info.id ?? String(clientId),
          name: info.name,
          color: info.color ?? '#64748b',
          isSelf: clientId === awareness.clientID,
        })
      }
      // Self first, then stable order so avatars don't shuffle on every change.
      present.sort((a, b) =>
        a.isSelf === b.isSelf ? a.clientId - b.clientId : a.isSelf ? -1 : 1,
      )
      setUsers(present)
    }

    const onStatus = ({ status: s }: { status: string }) => {
      // Don't downgrade 'synced' back to 'connected' on a repeat status event.
      if (s === 'connected') setStatus((prev) => (prev === 'synced' ? 'synced' : 'connected'))
      else if (s === 'connecting') setStatus('connecting')
      else setStatus('offline')
    }

    // 'sync' is what actually means "your edits reached the server".
    // 'connected' only means the socket opened.
    const onSync = (isSynced: boolean) => setStatus(isSynced ? 'synced' : 'connected')

    provider.on('status', onStatus)
    provider.on('sync', onSync)
    awareness.on('change', readPresence)

    provider.connect()
    readPresence()

    return () => {
      provider.off('status', onStatus)
      provider.off('sync', onSync)
      awareness.off('change', readPresence)
    }
  }, [session])

  // 3. Publish identity. Separate so renaming does not rebuild the session.
  useEffect(() => {
    if (!session) return
    session.provider.awareness.setLocalStateField('user', {
      id: user.id,
      name: user.name,
      color: user.color,
    })
  }, [session, user.id, user.name, user.color])

  return { session, status, users }
}

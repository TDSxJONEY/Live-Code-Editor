import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FileText, Loader2, Share2 } from 'lucide-react'
import { fetchDocument, NotFoundError, type DocumentMeta } from '../lib/api'
import { useCollaboration } from '../hooks/useCollaboration'
import { Editor } from '../components/Editor'
import { TitleInput } from '../components/TitleInput'
import { PresenceBar } from '../components/PresenceBar'
import { ShareModal } from '../components/ShareModal'
import { ConnectionStatus } from '../components/ConnectionStatus'
import type { LocalUser } from '../lib/user'

type LoadState =
  | { phase: 'loading' }
  | { phase: 'ready'; meta: DocumentMeta }
  | { phase: 'missing' }
  | { phase: 'error'; message: string }

export function DocumentPage({ user }: { user: LocalUser }) {
  const { id = '' } = useParams<{ id: string }>()
  const [load, setLoad] = useState<LoadState>({ phase: 'loading' })

  useEffect(() => {
    let cancelled = false
    setLoad({ phase: 'loading' })

    fetchDocument(id)
      .then((meta) => !cancelled && setLoad({ phase: 'ready', meta }))
      .catch((err) => {
        if (cancelled) return
        if (err instanceof NotFoundError) setLoad({ phase: 'missing' })
        else setLoad({ phase: 'error', message: 'Could not reach the server.' })
      })

    return () => {
      cancelled = true
    }
  }, [id])

  if (load.phase === 'loading') {
    return (
      <div className="grid min-h-full place-items-center text-slate-400">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }

  if (load.phase === 'missing' || load.phase === 'error') {
    return (
      <NotFound
        title={load.phase === 'missing' ? 'Document not found' : 'Something went wrong'}
        message={
          load.phase === 'missing'
            ? 'This link is invalid, or the document no longer exists.'
            : load.message
        }
      />
    )
  }

  // Keyed on id so switching documents tears the whole collaboration session down
  // rather than trying to rebind a live Y.Doc to a different room.
  return <DocumentEditor key={id} id={id} meta={load.meta} user={user} />
}

function DocumentEditor({
  id,
  meta,
  user,
}: {
  id: string
  meta: DocumentMeta
  user: LocalUser
}) {
  const { session, status, users } = useCollaboration(id, user)
  const [shareOpen, setShareOpen] = useState(false)

  const titleText = useMemo(() => session?.ydoc.getText('title') ?? null, [session])
  const shareUrl = `${window.location.origin}/livedoc/${id}`

  const onTitleChange = useCallback(
    (title: string) => {
      document.title = title.trim() ? `${title} — LiveDoc` : 'LiveDoc'
    },
    [],
  )

  useEffect(() => () => void (document.title = 'LiveDoc'), [])

  // The session is created in an effect, so it is null for the first tick only.
  if (!session || !titleText) {
    return (
      <div className="grid min-h-full place-items-center text-slate-400">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-none items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <Link
          to="/"
          className="flex flex-none items-center gap-2 text-sm font-semibold text-slate-900"
          title="LiveDoc home"
        >
          <span className="grid size-7 place-items-center rounded-lg bg-blue-600 text-white">
            <FileText className="size-4" />
          </span>
          <span className="hidden sm:inline">LiveDoc</span>
        </Link>

        <div className="mx-auto w-full max-w-sm">
          <TitleInput ytext={titleText} fallback={meta.title} onTitleChange={onTitleChange} />
        </div>

        <div className="flex flex-none items-center gap-3">
          <ConnectionStatus status={status} />
          <PresenceBar users={users} />
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm
              font-medium text-white transition hover:bg-blue-700"
          >
            <Share2 className="size-4" />
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>
      </header>

      <Editor ydoc={session.ydoc} provider={session.provider} user={user} />

      {shareOpen && <ShareModal url={shareUrl} onClose={() => setShareOpen(false)} />}
    </div>
  )
}

function NotFound({ title, message }: { title: string; message: string }) {
  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium
            text-white transition hover:bg-blue-700"
        >
          Create a new document
        </Link>
      </div>
    </div>
  )
}

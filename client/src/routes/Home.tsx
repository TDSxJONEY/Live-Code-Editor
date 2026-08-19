import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Loader2, Plus } from 'lucide-react'
import { createDocument } from '../lib/api'
import type { LocalUser } from '../lib/user'

export function Home({ user }: { user: LocalUser }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const doc = await createDocument()
      navigate(`/livedoc/${doc.id}`)
    } catch {
      setError('Could not create a document. Is the server running?')
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center p-6">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-xl bg-blue-600 text-white">
          <FileText className="size-6" />
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">LiveDoc</h1>
        <p className="mt-2 text-sm text-slate-500">
          Create a document, share the link, and write together in real time.
        </p>

        <button
          type="button"
          onClick={create}
          disabled={busy}
          className="mt-8 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3
            text-sm font-medium text-white shadow-sm transition hover:bg-blue-700
            disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          {busy ? 'Creating…' : 'Create New Document'}
        </button>

        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

        <p className="mt-10 text-xs text-slate-400">
          Signed in as <span className="font-medium text-slate-600">{user.name}</span>
        </p>
      </div>
    </div>
  )
}

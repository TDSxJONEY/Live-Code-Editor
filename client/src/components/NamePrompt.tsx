import { useState } from 'react'
import { saveUser, type LocalUser } from '../lib/user'

interface Props {
  onDone: (user: LocalUser) => void
}

/** First-run identity. No auth in the MVP — a name in localStorage is enough. */
export function NamePrompt({ onDone }: Props) {
  const [name, setName] = useState('')
  const trimmed = name.trim()

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <form
        className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl ring-1 ring-slate-200"
        onSubmit={(e) => {
          e.preventDefault()
          if (trimmed) onDone(saveUser(trimmed))
        }}
      >
        <h1 className="text-lg font-semibold text-slate-900">What&rsquo;s your name?</h1>
        <p className="mt-1 text-sm text-slate-500">
          Collaborators will see this next to your cursor.
        </p>

        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="Joney"
          aria-label="Your name"
          className="mt-5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm
            outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
        />

        <button
          type="submit"
          disabled={!trimmed}
          className="mt-4 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white
            transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          Continue
        </button>
      </form>
    </div>
  )
}

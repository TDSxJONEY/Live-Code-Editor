import { useEffect, useRef, useState } from 'react'
import { initials } from '../lib/user'
import type { PresentUser } from '../hooks/useCollaboration'

const MAX_AVATARS = 3

export function PresenceBar({ users }: { users: PresentUser[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const shown = users.slice(0, MAX_AVATARS)
  const overflow = users.length - shown.length

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full py-1 pr-3 pl-1 transition hover:bg-slate-100"
        title={`${users.length} ${users.length === 1 ? 'person' : 'people'} here`}
      >
        <div className="flex -space-x-2">
          {shown.map((u) => (
            <span
              key={u.clientId}
              className="grid size-7 place-items-center rounded-full text-[10px] font-semibold
                text-white ring-2 ring-white"
              style={{ backgroundColor: u.color }}
            >
              {initials(u.name)}
            </span>
          ))}
          {overflow > 0 && (
            <span
              className="grid size-7 place-items-center rounded-full bg-slate-500 text-[10px]
                font-semibold text-white ring-2 ring-white"
            >
              +{overflow}
            </span>
          )}
        </div>
        <span className="text-xs font-medium text-slate-600">
          {users.length} {users.length === 1 ? 'person' : 'people'}
        </span>
      </button>

      {open && (
        <div
          className="absolute right-0 z-20 mt-2 w-56 rounded-xl bg-white p-1.5 shadow-lg
            ring-1 ring-slate-200"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Online now
          </p>
          <ul>
            {users.map((u) => (
              <li key={u.clientId} className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5">
                <span
                  className="size-2 flex-none rounded-full"
                  style={{ backgroundColor: u.color }}
                  aria-hidden
                />
                <span className="truncate text-sm text-slate-700">{u.name}</span>
                {u.isSelf && <span className="ml-auto text-xs text-slate-400">you</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

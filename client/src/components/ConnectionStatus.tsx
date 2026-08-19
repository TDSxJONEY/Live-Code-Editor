import type { ConnectionStatus as Status } from '../hooks/useCollaboration'

const LABELS: Record<Status, { text: string; dot: string; tone: string }> = {
  synced: { text: 'Saved', dot: 'bg-green-500', tone: 'text-slate-600' },
  connected: { text: 'Syncing…', dot: 'bg-amber-400', tone: 'text-slate-600' },
  connecting: { text: 'Connecting…', dot: 'bg-amber-400 animate-pulse', tone: 'text-slate-600' },
  offline: { text: 'Offline', dot: 'bg-red-500', tone: 'text-red-600' },
}

/**
 * In a real-time app the user must never have to wonder whether their edits left
 * the machine, so this reflects sync state and not merely socket state.
 */
export function ConnectionStatus({ status }: { status: Status }) {
  const { text, dot, tone } = LABELS[status]
  return (
    <div
      className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}
      role="status"
      aria-live="polite"
    >
      <span className={`size-2 rounded-full ${dot}`} aria-hidden />
      {text}
    </div>
  )
}

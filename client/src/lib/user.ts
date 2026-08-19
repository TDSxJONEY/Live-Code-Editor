const STORAGE_KEY = 'livedoc:user'

export interface LocalUser {
  id: string
  name: string
  color: string
}

/**
 * Cursor colours. Chosen to stay legible as a caret against white and as a chip
 * background with white text, so one value can serve both.
 */
export const USER_COLORS = [
  '#e11d48', // rose
  '#ea580c', // orange
  '#ca8a04', // amber
  '#16a34a', // green
  '#0891b2', // cyan
  '#2563eb', // blue
  '#7c3aed', // violet
  '#db2777', // pink
] as const

/** Stable per-identity colour, so a user keeps the same cursor across sessions. */
export function colorForId(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return USER_COLORS[Math.abs(hash) % USER_COLORS.length]!
}

export function loadUser(): LocalUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LocalUser>
    if (!parsed.id || !parsed.name) return null
    return {
      id: parsed.id,
      name: parsed.name,
      color: parsed.color ?? colorForId(parsed.id),
    }
  } catch {
    return null
  }
}

export function saveUser(name: string): LocalUser {
  const existing = loadUser()
  const id = existing?.id ?? crypto.randomUUID()
  const user: LocalUser = { id, name: name.trim().slice(0, 40), color: colorForId(id) }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
  return user
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase()
}

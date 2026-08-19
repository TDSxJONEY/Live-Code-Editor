export interface DocumentMeta {
  id: string
  title: string
  createdAt: string
}

export class NotFoundError extends Error {
  constructor() {
    super('Document not found')
    this.name = 'NotFoundError'
  }
}

export async function createDocument(): Promise<DocumentMeta> {
  const res = await fetch('/api/documents', { method: 'POST' })
  if (!res.ok) throw new Error('Could not create document')
  return (await res.json()) as DocumentMeta
}

export async function fetchDocument(id: string): Promise<DocumentMeta> {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}`)
  if (res.status === 404) throw new NotFoundError()
  if (!res.ok) throw new Error('Could not load document')
  return (await res.json()) as DocumentMeta
}

/** Same-origin in both dev (via the Vite proxy) and production. */
export function collabUrl(): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}/collab`
}

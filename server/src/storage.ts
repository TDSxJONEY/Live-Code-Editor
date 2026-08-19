import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { SCHEMA_SQL } from './schema.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

export interface DocumentMeta {
  id: string
  title: string
  createdAt: string
}

/**
 * Both backends implement the same contract. Postgres is the real one; the file
 * backend exists so the project runs with zero infrastructure when DATABASE_URL
 * is unset, which keeps the database from blocking the core WebSocket work.
 */
export interface Storage {
  readonly kind: 'postgres' | 'file'
  init(): Promise<void>
  create(id: string, title: string): Promise<DocumentMeta>
  get(id: string): Promise<DocumentMeta | null>
  exists(id: string): Promise<boolean>
  loadState(id: string): Promise<Uint8Array | null>
  saveState(id: string, title: string, state: Uint8Array): Promise<void>
  close(): Promise<void>
}

export const DEFAULT_TITLE = 'Untitled document'

// ---------------------------------------------------------------------------
// PostgreSQL
// ---------------------------------------------------------------------------

class PostgresStorage implements Storage {
  readonly kind = 'postgres' as const
  private pool: pg.Pool

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString, max: 10 })
  }

  async init(): Promise<void> {
    await this.pool.query(SCHEMA_SQL)
  }

  async create(id: string, title: string): Promise<DocumentMeta> {
    const { rows } = await this.pool.query<{ id: string; title: string; created_at: Date }>(
      `INSERT INTO documents (id, title) VALUES ($1, $2)
       RETURNING id, title, created_at`,
      [id, title],
    )
    const row = rows[0]!
    return { id: row.id, title: row.title, createdAt: row.created_at.toISOString() }
  }

  async get(id: string): Promise<DocumentMeta | null> {
    const { rows } = await this.pool.query<{ id: string; title: string; created_at: Date }>(
      `SELECT id, title, created_at FROM documents WHERE id = $1`,
      [id],
    )
    const row = rows[0]
    if (!row) return null
    return { id: row.id, title: row.title, createdAt: row.created_at.toISOString() }
  }

  async exists(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(`SELECT 1 FROM documents WHERE id = $1`, [id])
    return rowCount === 1
  }

  async loadState(id: string): Promise<Uint8Array | null> {
    const { rows } = await this.pool.query<{ state: Buffer | null }>(
      `SELECT state FROM documents WHERE id = $1`,
      [id],
    )
    const state = rows[0]?.state
    return state ? new Uint8Array(state) : null
  }

  async saveState(id: string, title: string, state: Uint8Array): Promise<void> {
    await this.pool.query(
      `UPDATE documents SET state = $2, title = $3, updated_at = now() WHERE id = $1`,
      [id, Buffer.from(state), title],
    )
  }

  async close(): Promise<void> {
    await this.pool.end()
  }
}

// ---------------------------------------------------------------------------
// Local files
// ---------------------------------------------------------------------------

interface FileIndexEntry {
  id: string
  title: string
  createdAt: string
}

class FileStorage implements Storage {
  readonly kind = 'file' as const
  private dir: string
  private indexPath: string
  private index = new Map<string, FileIndexEntry>()
  /** Serialises index writes so two concurrent saves cannot interleave a read-modify-write. */
  private writeChain: Promise<void> = Promise.resolve()

  constructor(dir: string) {
    this.dir = dir
    this.indexPath = join(dir, 'index.json')
  }

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    if (existsSync(this.indexPath)) {
      const raw = await readFile(this.indexPath, 'utf8')
      const entries = JSON.parse(raw) as FileIndexEntry[]
      for (const entry of entries) this.index.set(entry.id, entry)
    }
  }

  private persistIndex(): Promise<void> {
    // Write to a temp file then rename, so a crash mid-write cannot leave a
    // truncated index.json that would make every document look nonexistent.
    this.writeChain = this.writeChain.then(async () => {
      const tmp = `${this.indexPath}.tmp`
      await writeFile(tmp, JSON.stringify([...this.index.values()], null, 2), 'utf8')
      await rename(tmp, this.indexPath)
    })
    return this.writeChain
  }

  private statePath(id: string): string {
    return join(this.dir, `${id}.bin`)
  }

  async create(id: string, title: string): Promise<DocumentMeta> {
    const entry: FileIndexEntry = { id, title, createdAt: new Date().toISOString() }
    this.index.set(id, entry)
    await this.persistIndex()
    return { ...entry }
  }

  async get(id: string): Promise<DocumentMeta | null> {
    const entry = this.index.get(id)
    return entry ? { ...entry } : null
  }

  async exists(id: string): Promise<boolean> {
    return this.index.has(id)
  }

  async loadState(id: string): Promise<Uint8Array | null> {
    const path = this.statePath(id)
    if (!existsSync(path)) return null
    return new Uint8Array(await readFile(path))
  }

  async saveState(id: string, title: string, state: Uint8Array): Promise<void> {
    const path = this.statePath(id)
    const tmp = `${path}.tmp`
    await writeFile(tmp, state)
    await rename(tmp, path)

    const entry = this.index.get(id)
    if (entry && entry.title !== title) {
      entry.title = title
      await this.persistIndex()
    }
  }

  async close(): Promise<void> {
    await this.writeChain
  }
}

// ---------------------------------------------------------------------------

export async function createStorage(): Promise<Storage> {
  const url = process.env.DATABASE_URL
  const storage: Storage = url
    ? new PostgresStorage(url)
    : new FileStorage(join(__dirname, '..', 'data'))

  await storage.init()
  return storage
}

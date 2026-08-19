import { randomBytes } from 'node:crypto'

/** Document IDs are 8 lowercase hex chars, e.g. "8f72ab31". */
const ID_PATTERN = /^[0-9a-f]{8}$/

export function generateDocumentId(): string {
  return randomBytes(4).toString('hex')
}

/**
 * Guards every path that accepts an ID from the outside world. Because FileStorage
 * turns an ID straight into a filename, anything that is not exactly 8 hex chars —
 * `../`, absolute paths, null bytes — must be rejected before it gets that far.
 */
export function isValidDocumentId(id: unknown): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id)
}

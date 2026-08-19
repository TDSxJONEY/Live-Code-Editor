import type * as Y from 'yjs'

/**
 * Write `next` into a Y.Text as a minimal delete+insert.
 *
 * The naive binding for an <input> is "delete everything, insert the new value",
 * but that rewrites every character on every keystroke. Two people editing the
 * title at once would then each replace the other's text wholesale and the result
 * would flip-flop rather than merge. Trimming the shared prefix and suffix first
 * means a keystroke only touches the characters that actually changed, which is
 * what lets the CRDT merge concurrent edits at different positions.
 *
 * The diff is deliberately simple — it collapses any change into one contiguous
 * replaced range, which is exactly right for typing, pasting and selection-replace
 * in a single-line field.
 */
export function applyTextDiff(ytext: Y.Text, next: string): void {
  const prev = ytext.toString()
  if (prev === next) return

  let start = 0
  const maxStart = Math.min(prev.length, next.length)
  while (start < maxStart && prev[start] === next[start]) start++

  // Walk back from both ends, never crossing `start`.
  let endPrev = prev.length
  let endNext = next.length
  while (endPrev > start && endNext > start && prev[endPrev - 1] === next[endNext - 1]) {
    endPrev--
    endNext--
  }

  const deleteCount = endPrev - start
  const inserted = next.slice(start, endNext)

  const apply = () => {
    if (deleteCount > 0) ytext.delete(start, deleteCount)
    if (inserted.length > 0) ytext.insert(start, inserted)
  }

  // One transaction, so peers observe a single atomic change rather than a
  // transient state where the old text is gone and the new text is not yet in.
  if (ytext.doc) ytext.doc.transact(apply)
  else apply()
}

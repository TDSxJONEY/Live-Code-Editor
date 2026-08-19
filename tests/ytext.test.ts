import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { applyTextDiff } from '../client/src/lib/ytext'

function docWith(initial: string): { doc: Y.Doc; text: Y.Text } {
  const doc = new Y.Doc()
  const text = doc.getText('title')
  if (initial) text.insert(0, initial)
  return { doc, text }
}

/** Everything each doc knows, exchanged both ways — what the WebSocket layer does. */
function exchange(a: Y.Doc, b: Y.Doc): void {
  const updateA = Y.encodeStateAsUpdate(a)
  const updateB = Y.encodeStateAsUpdate(b)
  Y.applyUpdate(a, updateB)
  Y.applyUpdate(b, updateA)
}

describe('applyTextDiff', () => {
  it.each([
    ['', 'Hello', 'insert into empty'],
    ['Hello', 'Hello world', 'append'],
    ['world', 'Hello world', 'prepend'],
    ['Hello world', 'Hello brave world', 'insert in middle'],
    ['Hello world', 'Hello', 'delete from end'],
    ['Hello world', 'world', 'delete from start'],
    ['Hello brave world', 'Hello world', 'delete from middle'],
    ['Hello', 'Goodbye', 'full replace'],
    ['Notes', '', 'clear'],
  ])('%s -> %s (%s)', (from, to) => {
    const { text } = docWith(from)
    applyTextDiff(text, to)
    expect(text.toString()).toBe(to)
  })

  it('is a no-op when the text is unchanged', () => {
    const { doc, text } = docWith('My Project Notes')
    const before = Y.encodeStateVector(doc)
    applyTextDiff(text, 'My Project Notes')
    expect(Y.encodeStateVector(doc)).toEqual(before)
  })

  it('only rewrites the characters that changed', () => {
    // The point of the diff: appending must not touch the existing characters,
    // otherwise every keystroke would replace the whole title and clobber peers.
    const { doc, text } = docWith('Hello')

    const peer = new Y.Doc()
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc))
    const before = Y.encodeStateVector(doc)

    applyTextDiff(text, 'Hello!')

    const delta = Y.encodeStateAsUpdate(doc, before)
    Y.applyUpdate(peer, delta)
    expect(peer.getText('title').toString()).toBe('Hello!')

    // The incremental update carries the new character only — it does not re-send
    // the existing text, which is what a delete-all/re-insert would have done.
    expect(new TextDecoder().decode(delta)).not.toContain('Hello')
    expect(delta.byteLength).toBeLessThan(30)
  })

  it('merges concurrent edits at different positions instead of clobbering', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    a.getText('title').insert(0, 'Project Notes')
    exchange(a, b)

    // Two people edit opposite ends of the title at the same time.
    applyTextDiff(a.getText('title'), 'My Project Notes')
    applyTextDiff(b.getText('title'), 'Project Notes 2026')

    exchange(a, b)

    const result = a.getText('title').toString()
    expect(b.getText('title').toString()).toBe(result)
    // Both intentions survive. A naive delete-all/re-insert would keep only one.
    expect(result).toContain('My ')
    expect(result).toContain(' 2026')
    expect(result).toBe('My Project Notes 2026')
  })
})

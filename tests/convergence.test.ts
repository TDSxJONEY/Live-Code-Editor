import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'

/**
 * Acceptance test 5 — "both users type simultaneously, the document converges
 * without corrupting either user's changes" — expressed against the CRDT itself.
 *
 * These run on plain Y.Docs with updates passed by hand, which is exactly what the
 * WebSocket layer transports. No network, so they are fast and deterministic.
 */

/** Simulates the relay: each peer receives everything the other knows. */
function sync(...docs: Y.Doc[]): void {
  for (const from of docs) {
    const update = Y.encodeStateAsUpdate(from)
    for (const to of docs) {
      if (to !== from) Y.applyUpdate(to, update)
    }
  }
}

function paragraph(doc: Y.Doc, text: string): Y.XmlElement {
  const el = new Y.XmlElement('paragraph')
  el.insert(0, [new Y.XmlText(text)])
  doc.getXmlFragment('content').insert(doc.getXmlFragment('content').length, [el])
  return el
}

describe('CRDT convergence', () => {
  it('converges when two peers edit different paragraphs at once', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()

    paragraph(a, 'Shared intro.')
    sync(a, b)

    // Neither peer has seen the other's edit yet.
    paragraph(a, 'Written by A.')
    paragraph(b, 'Written by B.')

    sync(a, b)

    const rendered = a.getXmlFragment('content').toJSON()
    expect(b.getXmlFragment('content').toJSON()).toBe(rendered)
    expect(rendered).toContain('Written by A.')
    expect(rendered).toContain('Written by B.')
  })

  it('converges when two peers type into the same paragraph at once', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()

    paragraph(a, 'Hello')
    sync(a, b)

    const textOf = (doc: Y.Doc) =>
      (doc.getXmlFragment('content').get(0) as Y.XmlElement).get(0) as Y.XmlText

    // Concurrent inserts at the same position in the same text node.
    textOf(a).insert(5, ' everyone')
    textOf(b).insert(5, ' there')

    sync(a, b)

    const result = textOf(a).toString()
    expect(textOf(b).toString()).toBe(result)
    // Nothing is lost — both insertions survive, ordered deterministically.
    expect(result).toContain('everyone')
    expect(result).toContain('there')
    expect(result.startsWith('Hello')).toBe(true)
  })

  it('converges for three peers regardless of the order updates arrive', () => {
    const docs = [new Y.Doc(), new Y.Doc(), new Y.Doc()]
    const [a, b, c] = docs as [Y.Doc, Y.Doc, Y.Doc]

    paragraph(a, 'Base.')
    sync(a, b, c)

    paragraph(a, 'From A.')
    paragraph(b, 'From B.')
    paragraph(c, 'From C.')

    // Deliver in a deliberately awkward order: c->a, b->c, a->b, then settle.
    Y.applyUpdate(a, Y.encodeStateAsUpdate(c))
    Y.applyUpdate(c, Y.encodeStateAsUpdate(b))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    sync(a, b, c)

    const rendered = a.getXmlFragment('content').toJSON()
    expect(b.getXmlFragment('content').toJSON()).toBe(rendered)
    expect(c.getXmlFragment('content').toJSON()).toBe(rendered)
    for (const marker of ['From A.', 'From B.', 'From C.']) {
      expect(rendered).toContain(marker)
    }
  })

  it('reapplying the same update changes nothing (idempotent replay)', () => {
    // Reconnects resend state the peer may already have; that must be harmless.
    const a = new Y.Doc()
    const b = new Y.Doc()
    paragraph(a, 'Only once.')

    const update = Y.encodeStateAsUpdate(a)
    Y.applyUpdate(b, update)
    Y.applyUpdate(b, update)
    Y.applyUpdate(b, update)

    expect(b.getXmlFragment('content').toJSON()).toBe(a.getXmlFragment('content').toJSON())
    expect(b.getXmlFragment('content').length).toBe(1)
  })

  it('an offline peer catches up on reconnect without losing local edits', () => {
    // Acceptance test 8: disconnect, keep typing, reconnect, everything merges.
    const online = new Y.Doc()
    const offline = new Y.Doc()

    paragraph(online, 'Before the split.')
    sync(online, offline)

    // "Disconnected": no updates flow between them.
    paragraph(online, 'Added while the other was away.')
    paragraph(offline, 'Typed offline.')

    // "Reconnected": the provider exchanges state vectors and backfills.
    const missingForOffline = Y.encodeStateAsUpdate(online, Y.encodeStateVector(offline))
    const missingForOnline = Y.encodeStateAsUpdate(offline, Y.encodeStateVector(online))
    Y.applyUpdate(offline, missingForOffline)
    Y.applyUpdate(online, missingForOnline)

    const rendered = online.getXmlFragment('content').toJSON()
    expect(offline.getXmlFragment('content').toJSON()).toBe(rendered)
    expect(rendered).toContain('Added while the other was away.')
    expect(rendered).toContain('Typed offline.')
  })

  it('a stored snapshot restores the document exactly', () => {
    // This is what the server persists: Y.encodeStateAsUpdate -> bytea/file,
    // then a single Y.applyUpdate on the next room load.
    const original = new Y.Doc()
    paragraph(original, 'Persisted content.')
    original.getText('title').insert(0, 'My Project Notes')

    const snapshot = Y.encodeStateAsUpdate(original)

    const restored = new Y.Doc()
    Y.applyUpdate(restored, snapshot)

    expect(restored.getXmlFragment('content').toJSON()).toBe(
      original.getXmlFragment('content').toJSON(),
    )
    expect(restored.getText('title').toString()).toBe('My Project Notes')
  })
})

# LiveDoc

A real-time collaborative rich-text editor. Create a document, share the link, and
several people write in it at once — seeing each other's text, cursors and names
appear as they type, with no save button and no refresh.

React · TypeScript · Tiptap · Yjs (CRDT) · WebSocket · Node · PostgreSQL

---

## Quick start

```bash
npm install
npm run db:up      # PostgreSQL via Docker; skip this to use file storage instead
cp .env.example .env
npm run dev
```

Open <http://localhost:5173>, enter a name, click **Create New Document**, then open
the same link in a second browser.

Use a *different browser or a private window* for the second user — two tabs of the
same browser share `localStorage` and would be the same person.

**Without Docker:** skip `npm run db:up` and leave `DATABASE_URL` unset. The server
falls back to file snapshots in `server/data/`, and everything else behaves the same.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Server on `:1234` and Vite on `:5173` |
| `npm test` | CRDT convergence and title-merge unit tests |
| `npm run acceptance` | Drives the PRD acceptance tests against a running server |
| `npm run build` | Type-checks and builds both workspaces |
| `npm start` | Serves the built client and API from `:1234` on one origin |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:up` / `db:down` | Start / stop PostgreSQL |

## How it works

```
        Browser A                    Browser B
   ┌────────────────┐           ┌────────────────┐
   │     Tiptap     │           │     Tiptap     │
   │        ↓       │           │        ↓       │
   │      Y.Doc     │           │      Y.Doc     │
   └───────┬────────┘           └───────┬────────┘
           │      WebSocket  /collab/<id>       │
           └───────────────┬────────────────────┘
                           ▼
              ┌─────────────────────────┐
              │   Node WebSocket server │
              │   one Y.Doc per room    │
              └────────────┬────────────┘
                           │  debounced snapshot (2s)
                           ▼
              ┌─────────────────────────┐
              │  PostgreSQL  documents  │
              │  id · title · state     │
              └─────────────────────────┘
```

Tiptap edits a **Y.Doc**, a CRDT. Every change becomes an update that merges into any
other client's copy regardless of arrival order, which is what makes simultaneous
typing converge instead of overwriting. The WebSocket layer only transports those
updates and the awareness (presence) messages — it holds no merge logic of its own.

A single Y.Doc carries both the body (`content`, an XmlFragment bound to the editor)
and the title (`title`, a Y.Text bound to the header input), so the title syncs over
the same connection with no extra plumbing.

### Persistence

The server stores a **full document snapshot** (`Y.encodeStateAsUpdate`) rather than an
update log, so loading a room is a single `Y.applyUpdate`. Writes are debounced 2s and
flushed when the last client leaves or the process receives SIGINT/SIGTERM.

Storage sits behind one interface with two implementations
([`server/src/storage.ts`](server/src/storage.ts)): PostgreSQL when `DATABASE_URL` is
set, local files otherwise. The fallback means the project runs with no infrastructure,
which keeps the database from being a prerequisite for the collaboration work.

### Unknown documents 404

IDs are minted only by `POST /api/documents`. Both the metadata endpoint **and the
WebSocket upgrade** reject IDs the server has never issued, so a typo'd link cannot
quietly spin up a live room.

### API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/documents` | Mint a document, returns `{ id, title, createdAt }` |
| `GET` | `/api/documents/:id` | Metadata, or `404` |
| `GET` | `/api/health` | Liveness and active storage backend |
| `WS` | `/collab/:id` | Yjs sync + awareness |

## Project layout

```
client/            React app (Vite)
  src/components/  Editor, Toolbar, PresenceBar, ShareModal, TitleInput…
  src/hooks/       useCollaboration — owns the Y.Doc and the provider
  src/lib/         REST client, local identity, the title text diff
server/
  src/index.ts     Express routes + the manual WebSocket upgrade
  src/persistence.ts  Yjs room lifecycle, debounced snapshots, presence cleanup
  src/storage.ts   Storage interface + Postgres and file implementations
scripts/           acceptance.mjs — PRD checks over the real protocol
tests/             Yjs convergence and title-merge unit tests
```

## Deployment

`npm run build && npm start` serves the built client and the API from a single
origin on `PORT`, so one process is the whole deployment.

That process has to be a **long-lived Node server**, not a serverless function. The
collaboration model keeps one `Y.Doc` per room in memory for as long as anyone is
connected, and the WebSocket stays open for the length of the session — neither
survives a function that is frozen between requests. Any host that runs a container
or a persistent Node process works (Render, Railway, Fly.io, a VM). Set
`DATABASE_URL` for Postgres; leave it unset and the file backend takes over.

Running more than one instance would need a shared room layer as well: two processes
each holding the same room in memory would never see each other's updates. Sticky
routing by document ID is the smaller fix; a Redis-backed pub/sub between instances
is the real one.

## Notes on the implementation

Three things in this stack behave differently from what most tutorials show, and each
is commented at the relevant line:

**The Yjs 14 migration.** `@y/websocket-server@0.1.5` requires `yjs@^14.0.0-7`, which is
incompatible with the Yjs 13 that Tiptap needs — installing it produces a build that
fails at runtime rather than at install time. The server pins `0.1.1` exactly, the last
release declaring `yjs ^13.5.6`. `y-websocket` v3 is client-only; it no longer ships a
server. `npm ls yjs` should report exactly one version, deduped.

**Presence needed a fix.** The upstream server attributes an awareness client ID to
whichever connection first *announced* it, but every y-websocket client re-broadcasts
remote awareness it receives (its update handler ignores the origin). IDs therefore get
attributed to the wrong connection, and a user who closes their browser lingers in
everyone's presence list for ~30 seconds until the awareness timeout expires. Each
client here announces its own `clientId` as a query parameter so the server can remove
exactly the right state on disconnect — measured at ~2ms instead of ~33s. See
`dropClient()` in [`server/src/persistence.ts`](server/src/persistence.ts).

**Loading has to happen before the first sync.** `setPersistence().bindState` is invoked
without being awaited, so a client connecting immediately afterwards would receive sync
step 1 built from an empty document. Content is loaded in `setContentInitializor`
instead, whose promise is exposed as `doc.whenInitialized`, and the upgrade handler
awaits it before wiring up the connection.

Two smaller ones: `StarterKit` must be configured with `undoRedo: false`, because
Collaboration brings a Yjs-aware history and the default one would let a user undo other
people's edits; and `CollaborationCaret` overwrites the whole `user` awareness field, so
any data the presence list needs has to be passed through it too.

## Tests

`npm test` covers the merge behaviour directly on Y.Docs — no network, so it is fast and
deterministic:

- concurrent edits to different paragraphs, and to the same paragraph, converge
- three peers converge regardless of the order updates arrive
- replaying an update is idempotent (reconnects resend state)
- an offline peer catches up without losing local edits
- a stored snapshot restores the document exactly
- the title diff merges concurrent edits instead of clobbering them

`npm run acceptance` runs the PRD's acceptance criteria against a live server using the
same client library the browser uses.

## Not included

Per the PRD, the MVP deliberately excludes authentication, accounts, permissions,
comments, version history, folders, tables, image uploads and export. Anyone with the
link is an editor.

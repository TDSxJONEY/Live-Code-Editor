/**
 * Applied idempotently on every boot. An MVP does not need a migration tool.
 *
 * Kept as a TS module rather than a .sql file that gets read at runtime, because
 * `tsc` does not copy non-TS assets into dist/ — a .sql file would work under
 * `tsx watch` in dev and then throw ENOENT in the built server.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS documents (
  id         text PRIMARY KEY,
  title      text NOT NULL DEFAULT 'Untitled document',
  -- Full Y.Doc snapshot from Y.encodeStateAsUpdate(), not an update log,
  -- so hydrating a room is a single Y.applyUpdate().
  state      bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
`

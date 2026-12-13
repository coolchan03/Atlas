# Database browser

Platform: Windows first

Plugs in at: desktop/lib/dbbrowse.cjs (done), a new screen (not built)

## Done
- `desktop/lib/dbbrowse.cjs` opens a SQLite file read only, lists tables and columns, previews a table (500 rows at most) and runs one SELECT at a time. Anything else is refused.
- IPC and preload: `window.atlasDesktop.db.pick / schema / preview / query`. Every call returns `{ ok, ... }` or `{ ok: false, error }`.
- `desktop/test/dbbrowse-test.cjs` runs in `npm test` against a real file.

## Still to do
- A screen: pick a file, table list on the left, rows on the right, a query box under them.
- Copy a result as CSV.
- Write access, only after a prompt, if it is wanted at all.
- Let the model read a result through a tool, with the same read-only rule.

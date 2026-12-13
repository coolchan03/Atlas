# Database browser

Platform: Windows first

Plugs in at: desktop/lib/dbbrowse.cjs (done), a new screen (not built)

## Done
- `desktop/lib/dbbrowse.cjs` opens a SQLite file read only, lists tables and columns, previews a table (500 rows at most) and runs one SELECT at a time. Anything else is refused.
- IPC and preload: `window.atlasDesktop.db.pick / schema / preview / query`. Every call returns `{ ok, ... }` or `{ ok: false, error }`.
- `desktop/test/dbbrowse-test.cjs` runs in `npm test` against a real file.

- `src/database/DatabaseScreen.tsx`: pick a file, tables on the left (above on a narrow window), rows on the right, a one-query box, Copy as CSV. Home shows the tile only in the Windows app. Rendered test: `__tests__/rntl/databaseScreen.test.tsx`.

## Still to do
- Write access, only after a prompt, if it is wanted at all.
- Let the model read a result through a tool, with the same read-only rule.

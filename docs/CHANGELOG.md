# Atlantis changelog

This file records what changed by version and channel. It does not claim a device, Windows or browser test unless one is listed with the entry. Per-item audit status is tracked in `docs/AUDIT_IMPLEMENTATION_2026-12-23.md`.

## Channels and release manifests

- **developer** - a local or internal build. Only the version, channel, branch, commit and build date are required. Missing tests, tested devices, changelog or rollback notes are warnings.
- **preview** - a release candidate for testing. Needs a branch, commit and changelog. Missing checks, device results or rollback notes are warnings. Failed or missing device results stay visible.
- **stable** - a release for everyone. Validation fails unless every check passes, at least one tested device has result `pass` and none has `fail`, every migration is marked tested, the changelog is filled in, and rollback notes and artifacts are present.

Make a manifest with:

```
node scripts/release-manifest.cjs --channel preview --input my-release.json
node scripts/release-manifest.cjs --channel stable --input my-release.json --out docs/release-notes.md
```

Without `--input`, the script reads the current commit, branch, package version and time, and marks every check `not run`. It never marks a test as passed by itself. Release notes from a manifest show changes, known issues, migrations, checks, tested devices and rollback.

## Unreleased - audit implementation (23 December 2026, branch `freebuff/0e20c949530b4fcfbef92472`)

All items are uncommitted in the working tree. Focused unit and integration tests pass in code; device checks are still pending.

- Durable execution ledger (`src/execution/`): persisted jobs, steps, tool intents and completion receipts; restart recovery skips a side-effecting call that already succeeded; Goal Mode budgets, checkpoints, pause/resume and completion proof; per-platform background rules; large tool results saved in durable storage; paged long documents; approval wait states with idempotency keys.
- Browser tools: viewport-aware element discovery with scrolling and stable locators; cited page parts with headings, tables and links; shadow DOM and same-origin frames; authenticated bridge messages; semantic action risk; verified/inconclusive/failed outcomes; human handoff states with a visible Resume banner and `browse_resume` tool; private-address and redirect-hop checks shared with `read_url`.
- Windows native boundary: shell runs through a Job Object launcher with budgets and folder checks; shell, screen and other native actions require single-use host grants (renderer `approved` is ignored); screen tool failures return structured errors; tool audit records proposed action, approval, executed, output, changed resources and verification separately.
- Agents and teams: one effective-agent resolver for prompt, tools, skills, model and memory scope; per-agent model plan with visible fallback; searchable tool and skill pickers in the Agent editor; built-in agent promises and privacy wording corrected; Agent Lab workflows and traces; reviewable agent memory; agent delete with archive/reassign/default; action-capable roles with approval gating; parallel team workstreams with deterministic merge and conflict review; team journal checkpoints; team members use the shared native tool loop; canonical team deliverable; scoped specialist research.
- Skills, tools and research: skills labeled instructions-only or blocked with a reason; dependency graph, permission manifest and smoke test; paged skill loading; explicit web-research routing and prompt directive; nested tool schemas preserved and clear argument repairs; research breadth, logs, cross-source comparison, dates and citation checks; receipt image OCR boundary with low-confidence warnings; untrusted-content guard after fetched text.
- Product and UX work landing in parallel on the same branch (`src/workcenter/`, `src/projects/`, documents, backup, settings, diagnostics, coding, accounting, leads, jobs, MCP, long-message handling): see `docs/AUDIT_IMPLEMENTATION_2026-12-23.md` for status and tests per item.
- New tools this round: packaging report (`scripts/packaging-report.cjs`, audit E09) and release manifest/channel validation (`scripts/lib/release-manifest.cjs`, `scripts/release-manifest.cjs`, audit H26); performance budgets and regression report module (`src/services/performance/`, audit H27); research evidence citation helpers (`src/services/researchEvidence/`, audit H17); shared adapters for outcomes, permissions, task lifecycle, agent context, schema and model routing (`src/services/shared/`, audit H30); window layout rules for docked inspector, saved split pane and side-by-side projects (`src/workspace/windowLayout.ts`, audit H02).

Known gaps for this entry: no APK, desktop or web release was built; no phone, Windows or two-device test was run; Windows package sizes, R8 shrinking and device performance numbers are not measured. See `docs/KNOWN_ISSUES.md` and the tracker.

## 0.0.601 - 22 December 2026

Code state recorded in `docs/RELEASE_AUDIT_2026-12-22.md`; device, Windows and browser checks were still pending for that release.

- Themes: theme decorations for all 28 palettes using named design colours.
- Windows: screen tools send a vision screenshot; tools needing a Windows WebView are hidden on the web build; shell with modes, approval, denylist, folder limits, stop and audit; side rail, command palette, keyboard shortcuts; portable updater compares the build number; local SearXNG setup and cloned voices.
- Agents and tools: approved person tools (`ask_person`, approval gate, tool audit log, `draft_message`, calendar edit, spreadsheet tools, `work_in_steps`, `step_plan`), resume tools, book pipeline with pause/resume and Markdown export, writing project migration for old projects.
- Sync: docmanifest progress, tombstones to Trash, sync screen lists removed items, shared last-sync time, compact long chats by size, half-received files cleared.
- Stability: crash journal and native exit reasons at launch; long-message handling (tests only); `statement_to_csv` tested on text only; bug fixes in code for chat header alignment, stable composer key, Enter/Ctrl+Enter send on Windows and web, and clear GPU probe explanation for exit 3221225781.
- Tool groups with section search across chats, projects, documents, settings and tools; Health inside Self check; offline feed labels invented people and posts as fiction; wide screens fill the window; Home and Settings two-column grids balance by height.

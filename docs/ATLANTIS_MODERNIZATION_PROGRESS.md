# Atlantis modernization progress

The detailed scope is `ATLANTIS_MODERNIZATION_MASTER_PLAN.txt` in the existing `D:\AI Projects\Atlas` checkout. This is a multi-release effort; this checklist tracks verified implementation rather than assuming planned features are missing.

## Status by workstream

- [ ] Rebrand Atlas to Atlantis, including backward-compatible identity and emergency Atlas agent migration. Not started; requires identifier, migration, and name availability audit before product-facing changes.
- [x] Windows document attachment picker and drag/drop route files through existing parsing and chat attachment handling.
- [ ] Finish attachment acceptance coverage for unique-sentence retrieval, multiple/large files, external drives, spaces, and persistence across turns.
- [ ] Complete incognito review for persistent memory, retrieval, indexing, background tasks, exports, backups, sync, and indirect tool paths.
- [ ] Complete project-scoped retrieval and operation-bound approvals/action history review.
- [ ] Measure RAM, load latency, prompt processing, generation speed, retrieval accuracy, and answer quality before inference tuning.
- [ ] Consolidate capability discovery, agent/project assignment, task relevance, validation, and per-action permissions.
- [ ] Build business and other project templates on the existing project, role, roundtable, and CRM systems.
- [ ] Continue desktop UX modernization beyond the existing menu, tabs, sidebar, shortcuts, and command palette.
- [ ] Unify widgets, artifacts, code previews, versions, and project references without duplicating existing task or memory systems.
- [ ] Review themes, accessibility, tablet/foldable layouts, Easy Mode, diagnostics, and multimodal resource limits.

## Completed in this checkout

### Windows local-model process lifecycle

- `desktop/lib/childLifecycle.cjs` waits for the child `exit` event and reports bounded shutdown failure.
- `desktop/lib/llama.cjs` shares concurrent stop requests, awaits all model-server exits, and waits for failed startup cleanup before backend fallback. Shutdown immediately disables new starts, preventing an in-progress GPU fallback from spawning a server after the shutdown snapshot. If cleanup fails, it refuses to start another backend over a possibly live model process.
- `desktop/lib/gracefulShutdown.cjs` makes Electron wait for cleanup before quitting. `desktop/main.cjs` awaits llama-server, image, Nearby Sync, and active shell cleanup.
- `desktop/test/lifecycle-test.cjs` covers waiting for child exit, already-exited children, bounded timeout, and duplicate quit requests.

- Desktop suite: `npm --prefix desktop test` passed, including the new lifecycle test and all existing desktop tests.
- Node syntax checks passed for the changed CommonJS files; `desktop/package.json` parses and `git diff --check` is clean.
- Local ESLint could not run: the available dependency tree lacks the repo's `@react-native` ESLint config. CI remains the full lint/typecheck gate.
- No physical Windows model test has been run in this session. The process fix is covered with deterministic child-process lifecycle tests; real GGUF/GPU driver cleanup still needs device verification.

## Next priorities

1. Finish this batch's code review and PR checks, then publish a Windows release if CI passes; Android code is unchanged.
2. Audit and repair the identified remaining Windows document retrieval path, including a unique sentence across chat turns.
3. Continue the privacy and project isolation audit against the actual storage, retrieval, indexing, sync, and tool execution layers.
4. Work through the rest of the master plan in small integrated batches, recording evidence and limitations here.

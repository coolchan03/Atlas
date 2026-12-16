# Atlantis modernization progress

The detailed scope is `ATLANTIS_MODERNIZATION_MASTER_PLAN.txt` in the existing `D:\AI Projects\Atlas` checkout. This is a multi-release effort; this checklist tracks verified implementation rather than assuming planned features are missing.

## Status by workstream

- [ ] Rebrand Atlas to Atlantis, including backward-compatible identity and emergency Atlas agent migration. Not started; requires identifier, migration, and name availability audit before product-facing changes.
- [x] Windows document attachment picker and drag/drop route files through existing parsing and chat attachment handling.
- [ ] Finish Windows attachment acceptance coverage. Scoped read of long files and a unique sentence across chat turns are implemented and integration-tested; multiple files, very large files, external drives, spaces, persistence, and physical Windows testing remain.
- [ ] Complete incognito and project privacy review across indexing, background tasks, recovery, exports, backups, sync, and indirect tool paths. Verified so far: chat persistence excludes incognito chats; memory proposals and prompt retrieval exclude incognito/PIN-protected chats and protected projects; protected project documents use the encrypted vault; Nearby Sync filters incognito chats and carries protected records only through their sealed paths; project export excludes incognito/PIN-protected chats; backups sanitize credentials and keep protected records sealed; private/protected/unknown tool audits, approvals, and offline queued sends are session-only. Recovery copies, all background/indexing entry points, and end-to-end cross-device restore still need review.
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

### Selective chat attachment retrieval

- `src/services/chat/attachmentReader.ts` resolves only document IDs present in the active conversation and produces a compact in-chat reference list without exposing storage paths.
- `src/services/documentService.ts` reads bounded text sections or up to four PDF pages from the persisted attachment source. The model can continue with a returned character offset or PDF page offset.
- `read_attached_document` is a read-only tool in the Files capability group and is added to project defaults. Existing tool-group and safe-mode controls still decide whether the model receives it.
- `src/screens/ChatScreen/useChatGenerationActions.ts` restores attachment references into later-turn context when that capability is enabled. Statement holdback notices now include the attachment reference.
- `src/services/tools/chatPrivacy.ts`, `toolGate.ts`, `toolAudit.ts`, and `toolApprovals.ts` keep audit events and tool approvals for incognito, protected, or unknown chat scopes in memory only; deleting a chat removes its ephemeral records through `src/stores/chatStore.ts`.
- `src/services/chat/offlineSendQueue.ts` refuses to persist text from incognito/protected/unknown chats, scrubs legacy restricted entries on hydration/persistence, refuses to drain them, and drops queued sends when a chat is deleted.
- The first CI run caught a dependency cycle through the chat privacy lookup. `chatPrivacy.ts` now reads the stores through their registered references, and the local dependency-cruiser check passes with no new violations.
- Privacy paths reviewed in this batch: chat persistence, memory prompt/write scope, protected-project RAG storage, Nearby Sync snapshots and store sanitization, project export, and portable backup serialization. This is a scoped review, not a complete privacy audit; recovery copies, indexing/background entry points, and cross-device restore remain open.
- Integration tests confirm a unique late sentence is retrievable through the tool, PDF page reads are bounded, unsupported and unknown attachments are rejected, and private tool audit/approval plus new and legacy offline queue persistence are scoped correctly. Focused Jest run: 3 suites / 10 tests passed; `npx tsc --noEmit`, ESLint on changed TypeScript files, `git diff --check`, and `npm run depcruise` passed locally. Final CI is still running.
- Scanned PDFs with no selectable text are identified page by page but are not OCR-processed in this batch. OCR/vision fallback, external-drive access, and physical Windows validation remain open.


## Next priorities

1. Finish this batch's code review and PR checks, then publish a Windows release if CI passes; Android code is unchanged.
2. Complete Windows attachment acceptance with multi-file, large-file, external-drive, spaces-in-path, and retry/persistence cases; evaluate OCR/vision fallback for scanned PDFs.
3. Continue the privacy and project isolation audit against the actual storage, retrieval, indexing, sync, and tool execution layers.
4. Work through the rest of the master plan in small integrated batches, recording evidence and limitations here.

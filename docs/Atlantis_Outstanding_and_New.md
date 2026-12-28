# Atlantis — Outstanding fixes and new refinements (status copy)

Revision: `c0fca44ea` plus uncommitted worktree changes on `feat/phase-1-reliability` (2026-12-28).
Status words: **verified locally** = focused test/check passed here; **implemented, target verification pending** = code and substitutes exist, but the required device/host/CI target was not available in this environment; **open** = not completed.

## Outstanding scope

No original ID row is closed by this pass. The ID lists below still need checking against the original audit notes: Phase 1 `GAP-01, GAP-02, GAP-03, GAP-07..GAP-18`; Phase 2 `P2-B01..P2-B11`; Phase 3 `P3-B01..P3-B09` (including spelling `P3-BO1`).

## 1. PDF font embedding

- [x] **Trace and failing sample.** Traced the real book export: `src/book/bookTypeset.ts` (`typesetBook`) and `src/services/pdf/pdfExport.ts` (`writePdf`) now reach `buildEmbeddedPdfBytes` in `src/services/pdf/pdfWriter.ts`. Evidence: `__tests__/unit/book/bookTypeset.test.ts`, `__tests__/integration/pdf/pdfEmbedding.test.ts` — **verified locally**.
- [x] **Embedded font bytes.** Added `@pdf-lib/fontkit@1.1.1`; bundled and registered OFL PT Serif regular/bold/italic (`AtlasBook.ttf`, `AtlasBookBold.ttf`, `AtlasBookItalic.ttf` in Android assets and `web/public/fonts/`). Measurement and drawing use the same embedded objects. Evidence: `src/services/pdf/pdfFonts.ts`, `src/services/pdf/pdfWriter.ts`, `src/book/bookTypeset.ts`, `package.json` — **verified locally**.
- [x] **Asset loading, errors, fixtures.** Missing assets throw `fonts-unavailable`; damaged font bytes throw `fonts-invalid`; unsupported glyphs throw `unsupported-glyph` with affected characters/snippet. Real write path uses temp bytes, validation, backup and restore. Evidence: `src/services/pdf/pdfFonts.ts`, `src/services/pdf/pdfExport.ts`, `__tests__/unit/pdf/pdfFonts.test.ts`, `__tests__/helpers/pdfFonts.ts` — **verified locally**.
- [x] **Face/Unicode coverage tests.** Regular, bold and italic faces; accents, curly punctuation, ligatures, Cyrillic, Polish, chapter breaks and final paragraph; missing-font and unsupported-glyph cases; 6×9 book and landscape slides. Evidence: `__tests__/integration/pdf/pdfEmbedding.test.ts`, `__tests__/unit/book/bookTypeset.test.ts`, `__tests__/integration/phase2/bookAcceptance.test.ts` — **verified locally**.
- [ ] **Independent parser in CI.** Added workflow `.github/workflows/atlas-pdf-embedding.yml` and independent `pypdf` + poppler checker `scripts/pdf/verify_pdf_embedding.py` (walks Type0 descendant fonts, checks embedded streams, Unicode page text, page order, final marker, text positions and font-free rendering). Local `pypdf` check confirmed embedded PT Serif Bold/Regular streams and matching Unicode text for `artifacts/pdf/sample.pdf`; local poppler render and hosted CI run did not run (no `pdftoppm` in this VM; no push/CI credentials). **Implemented, target verification pending: rerun the workflow on a hosted runner with poppler-utils installed.**

## 2. Blocked checks and alternatives

### Builds, navigation and layouts
- [ ] Android CI build/emulator smoke — **open**: no local Android SDK/device and workflows cannot be triggered from this VM.
- [ ] Windows CI packaged launch — **open**: no Windows Electron host and workflows cannot be triggered from this VM.
- [ ] Web CI production build/browser checks — **open**: no local production web build/browser run here; existing workflows stay untouched.
- [ ] Runtime route trace — **open**.
- [ ] Visual checks — **open**: no device/desktop viewer here.

### Real inputs, models and services
All rows in the original table remain **open** for real targets; injected substitutes already exist in the repository (picker/OCR/model-load/book/Deep Research/email/camera-audio/image fixtures) and were not expanded here:
- File pickers, PDF OCR, model load failures, book model, Deep Research, desktop email, camera/calls, audio/image — **target verification pending** (native/real-engine runs).

### Failure recovery and isolation
- [ ] **Cancel.** PDF export replacement failure keeps the old file and removes the temp file (`__tests__/integration/pdf/pdfEmbedding.test.ts`, **verified locally**). Other cancel points (generation/OCR/download) remain **open** for target runs.
- [ ] **Disk full.** Injected storage-full at PDF replacement is tested and restores the backup (`__tests__/integration/pdf/pdfEmbedding.test.ts`, **verified locally**). Temporary-write/flush cases and quota-limited volume remain **open**.
- [ ] **Removable storage.** **Open**: no disposable storage adapter/volume test added.
- [ ] **PIN isolation.** **Target verification pending**: existing phase 1 isolation tests only; locked-project/restart inspection not run.
- [ ] **Crash recovery.** **Target verification pending**: generation checkpoint and crash tests exist (`__tests__/unit/services/generationCheckpoint.test.ts`, phase 1 resilience); packaged/worker termination runs not done.

### Performance and release evidence
- [ ] Performance instrumentation with monotonic timers, ≥3 trials, median/worst — **open** (no target) .
- [ ] Always-run evidence step for existing CI jobs — **implemented, target verification pending** only for the new PDF workflow (`.github/workflows/atlas-pdf-embedding.yml`, `if: always()` collects revision/environment/artifact hashes and uploads artifacts); existing CI workflows not changed.
- [ ] Unsigned manifest through authorized release signer — **open**: no signing credentials/service.

## 3. Refinements

| Priority | Refinement | Status, revision `c0fca44ea` + worktree, result and evidence |
|---|---|---|
| 1 | Safe draft and send recovery | **Implemented, target verification pending.** Existing per-chat ordinary drafts exclude private chats (`src/chats/draftStore.ts`). Added optional 0–5000 ms pre-dispatch window with Undo that restores text, draft and attachments (`src/chats/sendUndo.ts`, `src/components/ChatInput/index.tsx`, `src/components/ChatInput/Attachments.tsx`; default 0 keeps immediate send unless `sendUndoWindowMs` is passed). Verified: `__tests__/unit/chats/sendUndo.test.ts`, `__tests__/rntl/components/ChatInput.test.tsx` (“optional send undo window”). Remaining: expose the optional setting in Settings and verify on device. |
| 2 | Reliable reading position | **Implemented, target verification pending.** Existing stop-follow/Jump-to-latest and `maintainVisibleContentPosition` kept; added unread count while scrolled up during incoming assistant replies and a “N new”/“New reply” badge (`src/screens/ChatScreen/index.tsx`, `src/screens/ChatScreen/ChatMessageArea.tsx`). Remaining: rendered/browser/device check for rotation, text resizing and unread badge; no new UI test added. |
| 3 | Interrupted responses | **Implemented, target verification pending.** Added action-menu items “Continue answer” and “Retry with another model” next to existing Retry (`src/components/ChatMessage/components/ActionMenuSheet.tsx`, `MessageOverlays.tsx`, `ChatMessage/index.tsx`, `MessageRenderer.tsx`). Continue keeps the original answer and requests only the missing tail (`src/chats/interruptedResponse.ts`); retry-another opens the model picker and retries after selection (`src/screens/ChatScreen/index.tsx`). Verified helpers: `__tests__/unit/chats/interruptedResponse.test.ts`. Remaining: device/browser flow check with a real interrupted response and tool call. |
| 4 | Agent steering | **Implemented, target verification pending.** Long-run jobs accept queued instructions, apply them at the next safe checkpoint between units/closing passes, snapshot them in `appliedSteering`, include them in prompts, and show queued/applied state with a steer box (`src/longrun/types.ts`, `engine.ts`, `service.ts`, `LongRunScreen.tsx`). Existing pause/resume and plan display remain; failed unit errors now include `(tried 2 times)` after the bounded retry limit. Verified: `__tests__/integration/longrun/steering.test.ts`; existing pause/resume retry tests still run. Remaining: device UI check and live model run. |
| 5 | Reversible changes | **Implemented, target verification pending.** Existing diff preview, checkpoints and Undo kept. Added external-edit detection: checkpoints record the hash of text written after an approved write (`markFileCheckpointApplied`) and restore refuses with a clear message when the file changed outside Atlantis or disappeared (`src/services/checkpoints/fileCheckpoints.ts`, `src/atlasTools/deviceTools.ts`). Verified: `__tests__/unit/services/checkpoints/restoreExternalEdit.test.ts`. Remaining: device test of undo after editing the same file in another app. |
| 6 | Memory inspector | **Implemented, target verification pending.** Existing `MemoryCenterScreen` already lists saved facts, source, edit/delete and rules; added source/scope/reason line and an Exclude/Include-again action, backed by paused-rule retrieval exclusion (`src/memoryCenter/memoryCenter.ts`, `MemoryCenterScreen.tsx`, `src/services/memorySelection.ts`). Verified: `__tests__/unit/memoryCenter/memoryInspector.test.ts` proves paused facts disappear from retrieval. Remaining: rendered/device check of the new reason line and toggle. |
| 7 | Local performance profiles | **Open** (out of this pass). |
| 8 | Context and model storage | **Open** (out of this pass). |
| 9 | Conversation utilities | **Open** (out of this pass). |
| 10 | Windows Quick Ask | **Open** (out of this pass). |
| 11 | Desktop conveniences | **Open** (out of this pass). |
| 12 | Reusable workflows | **Open** (out of this pass). |
| 13 | Connector maintenance | **Open** (out of this pass). |
| 14 | Author controls | **Open** (out of this pass). |
| 15 | Theme and Shelly polish | **Open** (out of this pass). |

## Completion rule

Closed above only when a local check passed and the evidence path is listed. Anything marked implemented, target verification pending still needs the named target run before it can be closed. `docs/release-evidence/web.json` and `windows.json` were not modified.

## Second pass — 2026-12-28 (revision `c0fca44ea` + uncommitted worktree)

### Refinements 7–15: local rules and tests added

| Row | Result | Evidence | Remaining target check |
|---|---|---|---|
| 7 Local performance profiles | **Implemented, target verification pending.** Stable-profile chooser uses ≥3 trials, spread limit, override, and engine-version invalidation. | `src/services/performance/localProfile.ts`; `__tests__/unit/refinements/refinements7to15.test.ts` | Run on a real device/model and save the winning backend per device. |
| 8 Context and model storage | **Implemented, target verification pending.** Splits usage by attachments/memory/conversation, edits summaries, totals files, finds duplicates. | `src/services/context/contextStorage.ts`; same unit test | Wire the breakdown panel and check a large real context. |
| 9 Conversation utilities | **Implemented, target verification pending.** Bookmarks, attachment search, format copy, find/replace, paste-as-file, one-message model override. | `src/chatTools/conversationUtilities.ts`; same unit test | Wire menus in Chat and check on a device/browser. |
| 10 Windows Quick Ask | **Implemented, target verification pending.** Shortcut/window bounds, input validation, Esc dismiss, open result in workspace. | `src/quick/quickAskPolicy.ts`; same unit test | Register the shortcut in the Windows host and test the real window. |
| 11 Desktop conveniences | **Implemented, target verification pending.** Middle-click close, divider double-click reset, Show in folder command, taskbar progress, tray, safe session restore (private/locked excluded). | `src/windowsHost/desktopConveniences.ts`; same unit test | Check the packaged Windows shell. |
| 12 Reusable workflows | **Implemented, target verification pending.** Finished run to editable skill, parameter inputs, secret/private-path redaction, permission recheck. | `src/workflows/reusable.ts`; same unit test | Convert a live run and run the skill. |
| 13 Connector maintenance | **Implemented, target verification pending.** Expiry warnings, duplicate actions, usage limits, secret-free export, missing-connector hint. | `src/integrations/maintenance.ts`; same unit test | Check with real connector settings and a failed live task. |
| 14 Author controls | **Implemented, target verification pending.** Chapter counts, character knowledge, timeline, open threads, phrase preferences, print preview, separate critic/continuity reports. | `src/book/authorControls.ts`; same unit test | Check book screen UI and a real manuscript. |
| 15 Theme and Shelly polish | **Implemented, target verification pending.** Per-property reset, independent decoration toggle, compact density, full/minimal/hidden mascot, activity click, reduced motion. | `src/theme/polish.ts`; same unit test | Check Appearance screen, Shelly click and reduced motion on a device. |

### Blocked checks: three workarounds used for each block

Every block below has three paths: (1) a local substitute that ran, (2) a CI or scripted path ready to run, (3) a hardware/host checklist for the remaining real target. Real-device and signed-release evidence is still not claimed.

| Block | Workaround 1 (ran locally) | Workaround 2 (CI/script) | Workaround 3 (remaining target) |
|---|---|---|---|
| Real device/browser checks for rows 1–6 | Jest/RTL tests for send undo, action menu helpers, memory center, steering, checkpoints, PDF export | Existing web/android/windows workflows; PDF workflow | Open on phone and browser; check undo bar, scroll unread badge, Continue/Retry, steer box, memory reason line |
| Android build/smoke | Pure logic and UI-render tests; YAML parse of workflow | `atlas-android-tests.yml` now always collects evidence and uploads it | Hosted emulator/APK smoke on a runner with SDK |
| Windows packaged launch | Pure desktop helpers tested; YAML parse of workflow | `atlas-windows.yml` now always collects evidence; package scripts already present | Windows runner launch against a disposable profile |
| Web build/browser | Component and routing tests; local web packages are not installed here | `atlas-web.yml` browser checks remain; PDF workflow adds hosted parser | Build and run Playwright jobs on a hosted runner |
| Runtime route trace | `createRouteTracer` + `sanitizeRouteParams` test; chat text excluded, dead ends/unknown routes flagged | `src/navigation/routeTrace.ts` ready for test-build wiring | Capture traces on each device entry point and compare with routes |
| Visual checks | Structural Jest/RTL tests; no visual claim | Workflows retain browser/screenshot steps | Manual phone cover/tablet/landscape/800×600/1024×768/1440×900 checks at 200% text |
| Removable storage | `writeToRemovable` test: vanished volume stops, new identity needs reselect | `src/services/storage/removableTarget.ts` ready for adapter wiring | Test real removable volume disconnect/reconnect |
| PIN isolation | Test proves memory mode off returns nothing and locked/private tabs do not reopen; existing isolation tests | Existing project lock tests | Two locked projects, restart, inspect search/previews/logs |
| Crash recovery | Generation checkpoint tests and file checkpoint restore/safety-copy tests exist | Phase 1 resilience tests | Kill packaged worker before/after save, restart, verify one artifact |
| Cancel and disk full | PDF export replacement failure test keeps old file and cleans temp; backup restore on injected disk-full | `atlas-pdf-embedding.yml` runs export on CI | Repeat cancel/disk-full during generation, OCR, download |
| Independent PDF parser | Local `pypdf` check passed fonts/Unicode for `artifacts/pdf/sample.pdf` | `atlas-pdf-embedding.yml` installs poppler and runs `scripts/pdf/verify_pdf_embedding.py` | Hosted run with `pdftoppm` render |
| Performance measurements | 3 trials with `performance.now()`, median/worst saved to `artifacts/performance/node-substitute.json` (`__tests__/integration/performance/trials.test.ts`) | Same test can run in CI with `ATLAS_PERF_ARTIFACT_DIR` | Measure real device cold start, first token, tokens/s, memory, cancel, OCR, export; keep separate from Node numbers |
| Release signing | `scripts/release/unsigned-manifest.cjs` built unsigned manifest in `artifacts/release/unsigned-manifest.json`; test signs and verifies, tamper fails | CLI accepts `--signer-command` for the authorized signer | Run with real signing service/key and verify exact artifacts |
| Evidence steps in existing CI | Steps added to core audit, Windows and Android workflows; YAML parse passes | They run `scripts/ci/collect-evidence.cjs` with `if: always()` and upload artifacts | Inspect uploaded evidence on a hosted run |

### Second-pass local checks

- 4 new suites (14 tests): pass. Covers refinements 7–15, removable storage, route trace, PIN/crash substitutes, release manifest signer, performance trials.
- `tsc --noEmit`: pass.
- `eslint` on new source files: 0 errors.
- YAML parse of `atlas-core-audit.yml`, `atlas-windows.yml`, `atlas-android-tests.yml`, `atlas-pdf-embedding.yml`: pass.
- Release evidence `web.json` and `windows.json`: unchanged.

Nothing in this second pass was viewed on a phone, desktop shell or real browser, and no hosted CI run or real signature was produced.

# Atlantis modernization status

This checklist tracks work against [`ATLANTIS_MODERNIZATION_MASTER_PLAN.txt`](./ATLANTIS_MODERNIZATION_MASTER_PLAN.txt). Status reflects checked repository or release evidence, not intent. `Partial` means some implementation exists but the full requirement is not validated.

## Current checkpoint

- Current development branch: `feat/atlantis-branding` for PR #50. PRs #45–#49, #51 and #52 are merged. PR #52's attachment durability fix passed both core checks. The visible-string follow-up is committed as `e50de34ce`; fresh PR checks and Windows packaging are running for it.
- Windows release: build 81 is published with installer, portable EXE and flash-drive ZIP at [atlas-windows-0.0.268-81](https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.268-81).
- Android: ARM64-only release build 584 is published at [atlas-584](https://github.com/coolchan03/Atlas/releases/tag/atlas-584), with a single APK. PR #50 renames the next public release title and APK asset to Atlantis; the tag and internal signed artifact name stay unchanged. The workflow supports a one-APK publish using `arm64_only=true`.
- User constraint: use `D:\AI Projects\Atlas`; the visual redesign is explicitly deferred for discussion. Do not use P:.

## Requirements checklist

| Requirement | Status | Evidence / remaining work |
|---|---|---|
| Repository instructions and master plan read | Complete | `AGENTS.md` and the entire master plan read on this checkpoint. |
| Windows chat attachment path, including document parsing and large-document retrieval | Partial | #41 fixed Windows file drops/routing; #43 added long-document retrieval; #44 added on-device OCR for scanned PDFs. Merged PR #52 (`dae2de0d8`) fixes silent fallback to an external or temporary URI when the durable copy fails and adds restart coverage. Still needs end-to-end Windows user testing with PDF, DOCX, TXT, CSV and XLSX, unusual paths, multiple/large files, retries and unique-sentence retrieval. |
| Android regular ARM64 APK from current code | Complete for packaging | Build 584 is published with a single ARM64 APK; physical-device install/use still needs validation. |
| Windows release from current code | Complete for packaging | Build 81 release is published with setup, portable and flash-drive assets. Physical user-machine validation remains. |
| Preserve private-chat persistence and prevent incognito retrieval | Partial | Merged PR #45 blocks project/PIN-protected chats from global Ask-my-notes and omits About You/profile, saved facts, journal context and agent memories from private/PIN prompts. Merged PR #51 hides ephemeral private-chat tool calls from the global Tool Audit screen. Still audit background jobs, exports, backups, indexing, sync, diagnostics and tool side effects for bypasses. |
| Project memory and retrieval isolation | Partial | Prompt memory scope checks the active conversation/project; PR #45 removes project chats from the global personal-notes index; merged PRs #48–#49 add explicit descendant-document sharing and child-to-parent content sharing. Still review every retrieval/index/export path and migrate legacy folder-sharing choices deliberately. |
| Permission presets and operation previews for sensitive writes | Partial | Central tool policy/approval infrastructure exists. Merged PR #46 fixes two confirmed tool-list bypasses. Still verify every destructive/file/network/tool path uses central enforcement and previews show before/after diffs. |
| Atlantis identity, with Atlas as the offline emergency agent | In progress | PR #50 updates app labels, desktop product name, web metadata and icons while preserving app IDs, storage paths, deep links and release tags. A follow-up sweep updates missed app labels and descriptions. Remaining: fresh CI/build validation for uncommitted follow-up, full visible-string sweep, Atlas emergency workspace migration, Windows installed-upgrade/portable validation and release review. |
| Agent/tool/skill consolidation and discovery | Partial / unaudited | Existing registries and capability-specific modules exist. Need inventory duplicates, classify tools vs skills vs agents vs project resources, and improve discoverability without rebuilding working utilities. |
| Project templates, business practice workspace and roundtable | Partial | PR #50 adds a Business project template and project-scoped Business team entry point; completed roundtable transcripts are saved to that project's chats. My Practice already tracks leads, clients, deadlines, time, invoices, intake, outreach and pricing, but its records remain device-wide rather than project-scoped. |
| Windows desktop menus, panels, layout, search and session restoration | Partial | Native application menu exists (#40). User deferred visual redesign for discussion; do not claim the desktop UX overhaul is complete. Audit and document behavior before implementation. |
| Reusable widgets, artifacts, generated-code viewer and safe execution | Partial / unaudited | Existing widget, artifact and sandbox modules exist. Verify inline/expanded surfaces, versioning, code viewer controls, and actual isolation before describing execution as sandboxed. |
| Themes, Easy Mode, Diagnostics, Android/tablet/foldable polish | Partial / unaudited | Existing theme and diagnostics infrastructure exists. Preserve terminal and iMessage styles; inspect existing Easy Mode/diagnostics rather than duplicating. Physical device, foldable, accessibility and battery/RAM checks remain. |
| Memory/context/RAM efficiency benchmarks | Partial / unaudited | Existing memory budgeting, compaction, retrieval and model residency code exists. Need baseline and measured idle/peak RAM, TTFT, prompt processing, token speed, retrieval quality and answer quality before tuning. |
| Cross-platform/device validation and lower-priority requirements | Not verified | CI tests are not proof of behavior on physical Android phones/tablets or Windows user machines. Track each device-only scenario and limitation explicitly. |

## This batch: personal notes retrieval boundary

- `src/notes/corpus.ts` now limits its global personal-chat index to ordinary, unfiled chats. Project conversations and private/PIN-protected conversations cannot enter this corpus.
- `src/notes/AskNotesScreen.tsx` now explains that boundary to users.
- Added unit, store-to-corpus integration, and rendered Ask-my-notes coverage under `__tests__/unit/notes/` and `__tests__/integration/`; fixtures include ordinary, project, incognito, individually PIN-protected and sealed chats.
- Verification: focused Jest suites passed (3 suites, 3 tests); ESLint passed; full `npx tsc --noEmit` passed.
- PR #45 merged to `main` as `3bab0b0c7`; CI passed. No GitHub review was submitted; the branch had no required review rule.

## Follow-up: persistent profile in restricted chat prompts

- `src/services/memoryPrompt.ts` now returns no About You/profile, saved facts, journal context, or agent memories for private, PIN-protected, sealed, missing, or mismatched chat scopes. Remote-model permission behavior for ordinary chats remains unchanged.
- Added unit coverage for the scope and memory builder, plus `__tests__/integration/privacy/privateMemoryPrompt.integration.test.ts` to verify assembled prompts for incognito and chat-PIN cases. Project PIN restrictions are covered by the pure scope rule.
- Verification: targeted tests passed (2 suites, 4 tests); ESLint passed; full `npx tsc --noEmit` passed.
- Changes were committed in PR #45 (`dc23b7c6e`) and merged after CI passed. The repository showed no required review rule.

## Bank statement and Markdown conversion audit

- The regular document path converts CSV/Office content to Markdown tables when the setting is enabled; the statement tool independently returns a Markdown table preview and saves the full CSV, so the chat does not display the transactions as one comma-filled paragraph.
- `readStatementOnDevice` reads selectable PDF text first and sends pages with little/no text through device OCR. If the balance check is off or dated rows are unreadable, it retries with a loaded vision model and adopts that result only when the full reconciliation ties. If vision still cannot prove it, the original extraction remains and the failure is disclosed.
- The statement output already uses the requested five fields (MM/DD/YYYY, full description, guessed vendor/customer, guessed account/category, signed amount); code performs cent-exact row and balance calculations, while guess fields are labeled.
- Verification: statement parser/reader and CSV suites passed (2 suites, 37 tests), covering selectable and scanned pages, OCR fallback, an explicit vision re-read seam, exact columns, CSV escaping, completeness, and failure-to-tie reporting.
- Remaining test gap: no single integration test currently exercises `readStatementOnDevice`'s end-to-end OCR -> conditional vision retry -> accepted/rejected reconciliation decision with its runtime services. The runtime behavior has been traced statically and the lower seams are covered.

## Windows attachment durability fix (PR #52)

- `src/services/documentService.ts` now rejects an attachment if its persistent app-data copy cannot be completed and verified by file size. It removes partial copies and reports the failure instead of registering the original temporary/external URI as a ready document.
- Added coverage for copy errors, missing/truncated copies, and a desktop restart simulation with a filename containing spaces. The restart test confirms the app-data copy remains readable after the original external grant is unavailable.
- Push and pull-request core checks passed; PR #52 merged to `main` as `dae2de0d848320f13ab7b606a7a829710826eef1`.
- Remaining: exercise the Windows picker and chat with real PDF, DOCX, TXT, CSV and XLSX files, including external drives, multiple/large files, retries and unique-sentence retrieval.

## This batch: explicit tool disable behavior (PR #46)

- `stepChat.enabledToolsFor` now uses the shared conversation tool policy. An agent with an explicitly empty tool list cannot fall back to app defaults during multi-step execution.
- Project capabilities remain defaults when a chat has no explicit list. A saved chat-specific list, including an empty one, no longer silently re-adds project defaults.
- Added unit and integration tests confirming disabled tools are absent from offered tools and are not called.
- PR #46 is merged after CI passed; its status-file conflict was resolved against the updated base.

## Model-start lifecycle audit checkpoint

- The text-model test screen loads through `activeModelService`; public text load/unload operations use the shared FIFO `modelResidencyManager` lock. Windows llama-server tracks children and awaits termination in `stopChild` on unload/shutdown (#42). This confirms protections exist, but does not reproduce the user's model-test/close/new-model failure.
- Confirmed screen bug: rerunning a completed model test replaced the saved prior model ID with the test model itself, removing the “switch back” path. Leaving the screen during a test only marked it cancelled; an in-flight generation continued and the test model remained resident.
- `src/screens/ModelTestScreen.tsx` now preserves the original model across repeat tests. On screen teardown during a test, it stops only the test's active text engine, unloads the test model if it is still selected, and restores the prior selection. If another model has taken over, teardown leaves it alone.
- Added integration coverage in `__tests__/integration/screens/textModelTestFlow.test.tsx` for repeating a test, unmounting during native model loading, interrupting generation, releasing the test model, and restoring the previous selection. Verification: 11 tests passed; ESLint and full `npx tsc --noEmit` passed.
- Windows app-close/relaunch and rapid test/close/switch still need packaged runtime validation; this screen fix does not establish that child-process shutdown is the only possible cause of the user's report.

## Explicit project document-sharing audit checkpoint

- Confirmed that RAG previously included every ancestor project's documents whenever a project was nested. There was no per-folder permission; the folder UI described this as automatic sharing. This allowed knowledge to flow into nested project contexts without a separate sharing control.
- Added `Project.shareDocumentsWithChildren` and a project edit switch. New projects persist sharing off by default; a project owner can grant its documents to projects nested beneath it. Folder pages now show whether the parent shares its documents.
- `scopeIds` and the central RAG `scopeOf` now omit ancestors whose sharing is disabled. Existing project records without the new field retain their prior folder-sharing behavior. New CPA study folders that are designed to share textbooks opt in explicitly; CPA practice progress continues to follow folder hierarchy independently of document permission.
- All new projects now default sharing off in the store, not just the project editor; existing stored projects without the flag preserve their previous sharing. CPA-generated study folders explicitly enable textbook sharing. CPA practice progress remains grouped by folder hierarchy independently from RAG document scope.
- Folder-based RAG tests now opt into sharing explicitly. Verification after the refinements: 3 suites, 16 tests passed across project tree, CPA scope/setup and RAG retrieval; changed-file ESLint, full `npx tsc --noEmit`, and `git diff --check` passed.
- Further audit found writing-project actions gather descendant documents and chats outside RAG retrieval. PR #49 adds explicit child-to-parent access for this workflow and is merged with project-editor coverage. Other retrieval and export paths still need review before calling project isolation complete.

## Parent-folder writing access follow-up

- Added `Project.shareContentWithParent` for a nested project's documents and chats used by folder-level writing actions. New projects default off; existing records without the field preserve established behavior. Project editing only shows the control when the project has a parent, and folder contents report whether the child shares upward.
- `writing/projectActions.scopeOf` now includes a nested branch only while every child on that path allows parent access. A visited set bounds traversal for malformed imported/synced project cycles. CPA-generated exam projects opt in because their study folder intentionally aggregates study material. Project hierarchy and CPA progress continue to use their own structural scope.
- Verification before merge: 4 suites, 41 tests passed across project editor, folder action scope, CPA hierarchy and project tree; after the cycle guard, the focused folder action suite, ESLint and full TypeScript check passed. PR #49 is merged. Legacy child projects remain shared by default for compatibility and need a migration/consent strategy before tightening their default.

## Atlantis identity and icon tranche

- User-approved icon direction: a simple monotone stone A, classical pediment, three flutes per pillar, small pillar feet, and a clam shell. The master art is `branding/atlantis-app-icon.png`; `python scripts/icon/make_icon.py` regenerates Android legacy, iOS, Windows, web and app logo PNG assets.
- Changed visible branding in Android/iOS display labels, home/about surfaces, desktop shell and installer product names, and the web title/manifest. Follow-up sweep changes web install/update/fatal/native messages, desktop help/shell/sync/model-start messages, and missed app-level labels/descriptions to Atlantis. Native IDs, Electron app ID, `atlas:` protocol, GitHub update tags, internal storage keys, and `%APPDATA%\\Atlas` stay unchanged to preserve upgrades and links. Installed Electron userData is explicitly pinned to the legacy `Atlas` directory; portable data remains `AtlasData` beside the executable.
- Updated the Windows workflow to package and publish Atlantis-named executables and assets while retaining the existing update channel/tag. Updated the Android release workflow and owner guide to use Atlantis for the visible workflow, release, and APK names; internal artifact plumbing remains compatible with the verified publishing workflow.
- Added a desktop test for installed data-path continuity and adjusted portable-zip path assertions for the renamed executable. The visible-string follow-up corrected missed Atlantis labels in agent activity, About You, approvals, web form permissions, artifacts, model/help surfaces and appearance, while retaining Atlas in emergency-specific surfaces. It also changes Telegram's description to Windows desktop; the existing `shownOnly` registry already hides Telegram off Windows and launcher-widget entries on Windows. Targeted Jest (6 suites, 38 tests), TypeScript, changed-file ESLint and `git diff --check` pass; ESLint reports three existing nested-template warnings in `AboutImportCard.tsx`. The existing feature-support suite verifies Telegram/launcher-widget platform filtering. Follow-up CI is not yet run.

## Windows pairing-code visibility audit

- The pairing-confirmation code UI already exists in `NearbySyncSettings`; an incoming first-pair event updates the shared service status, and the open sync panel renders the code beside its confirmation button.
- Extended `web/scripts/nearby-ui-test.mjs` to simulate an incoming phone-pair request after creating a Windows invitation and assert that the confirmation code appears and matches the invitation code.
- Verification: production web build completed and the Playwright nearby UI check passed (`matchingCode: true`). This exercises the desktop host bridge and rendered UI, but not a real Windows Firewall/hotspot or physical Android-to-Windows network exchange; keep that as a device validation item.

## Business project and roundtable continuity

- Confirmed My Practice already tracks leads, proposals, active clients, deadlines, time, invoices, intake, outreach drafts, pricing and setup. The Business team roundtable already includes CEO, CFO, HR, marketing, compliance and sales roles. These capabilities did not need duplicate implementations.
- Added a Business project type with grounded instructions and project quick starts. Its roundtable action opens the existing Business team format with project title, description and project ID.
- A completed Business team session started from a project is now archived once as a conversation in that same project's chat list, preserving project visibility and conversation history. Other roundtables and sessions started outside projects keep their existing behavior.
- Verification: project type rendered tests and roundtable engine tests passed (45 tests total); full TypeScript and ESLint checks passed. The desktop test suite passed; the web production build and smoke passed with existing bundle-size/font/chunk warnings. The Windows package check on the branding branch passed its prior commit; exact-commit validation for subsequent updater and visible-string edits is running. These changes are in PR #50.
- My Practice's client records remain in their existing device-wide store; they are not yet project-specific records. Project-wide business planning and roundtable history now live in the project, while client tracking remains in My Practice.

## Next priorities

1. Pass fresh core CI and exact-commit Windows packaging on PR #50, then merge it.
2. Complete manual Windows attachment coverage for PDF, DOCX, TXT, CSV and XLSX, including multiple, large, external-drive and retry cases.
3. Audit remaining cross-scope retrieval, export, indexing and persistence paths against incognito/project isolation; fix confirmed leaks with tests.
4. Continue through the master plan; the visual redesign remains deferred for discussion, and this checklist is not completion of the full app audit.

## Known external validation limits

- No physical Android device was used for OCR, Vulkan/OpenCL, battery, foldable, voice or real cross-device sync testing in this checkpoint.
- No manual Windows attachment trial with a user document was performed here. CI shell/file-flow coverage is useful but narrower than the full attachment acceptance matrix.
- The visual redesign remains intentionally deferred by the user.

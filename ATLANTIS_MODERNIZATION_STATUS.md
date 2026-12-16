# Atlantis modernization status

This checklist tracks work against [`ATLANTIS_MODERNIZATION_MASTER_PLAN.txt`](./ATLANTIS_MODERNIZATION_MASTER_PLAN.txt). Status reflects checked repository or release evidence, not intent. `Partial` means some implementation exists but the full requirement is not validated.

## Current checkpoint

- Current development branch: `fix/project-child-sharing`, stacked on `fix/explicit-project-sharing` (PR #48), which is stacked on model-test lifecycle PR #47 and tool-permission PR #46. PRs #45–#48 remain open pending automated review; CI is green on #45–#47 and running on #48.
- User constraint: use `D:\AI Projects\Atlas`; the visual redesign is explicitly deferred for discussion. Do not use P:.

## Requirements checklist

| Requirement | Status | Evidence / remaining work |
|---|---|---|
| Repository instructions and master plan read | Complete | `AGENTS.md` and the entire master plan read on this checkpoint. |
| Windows chat attachment path, including document parsing and large-document retrieval | Partial | #41 fixed Windows file drops/routing; #43 added long-document retrieval; #44 added on-device OCR for scanned PDFs. Still needs end-to-end Windows user testing with PDF, DOCX, TXT, CSV and XLSX, unusual paths, multiple/large files, retries, persistence and unique-sentence retrieval. |
| Android regular ARM64 APK from current code | Complete for packaging | Build 584 is published with a single ARM64 APK; physical-device install/use still needs validation. |
| Windows release from current code | Complete for packaging | Build 81 release is published with setup, portable and flash-drive assets. Physical user-machine validation remains. |
| Preserve private-chat persistence and prevent incognito retrieval | Partial | PR #45 fixes global Ask-my-notes admission of project/PIN-protected chats and omits About You/profile, saved facts, journal context, and agent memories from private/PIN prompts. Still audit background jobs, exports, backups, indexing, sync, diagnostics and tool side effects for bypasses. |
| Project memory and retrieval isolation | Partial | Prompt memory scope checks the active conversation/project; PR #45 removes project chats from the global personal-notes index. This batch adds a per-project descendant-document sharing permission to RAG scope. Still review every retrieval/index/export path and migrate legacy folder-sharing choices deliberately. |
| Permission presets and operation previews for sensitive writes | Partial | Central tool policy/approval infrastructure exists. This batch fixes two confirmed tool-list bypasses. Still verify every destructive/file/network/tool path uses central enforcement and previews show before/after diffs. |
| Atlantis identity, with Atlas as the offline emergency agent | Not started | App currently identifies as Atlas. Preserve app IDs, storage locations, deep links and update channels while designing migration; no rebrand or Atlas-agent relocation landed. |
| Agent/tool/skill consolidation and discovery | Partial / unaudited | Existing registries and capability-specific modules exist. Need inventory duplicates, classify tools vs skills vs agents vs project resources, and improve discoverability without rebuilding working utilities. |
| Project templates, business practice workspace and roundtable | Partial / unaudited | CRM, roles, business tools and project support exist. CEO/CFO/HR roundtable defaults, lead tracking and project-wide memory need requirement-by-requirement runtime verification. |
| Windows desktop menus, panels, layout, search and session restoration | Partial | Native application menu exists. User deferred visual redesign for discussion; do not claim the desktop UX overhaul is complete. Audit and document behavior before implementation. |
| Reusable widgets, artifacts, generated-code viewer and safe execution | Partial / unaudited | Existing widget, artifact and sandbox modules exist. Verify inline/expanded surfaces, versioning, code viewer controls, and actual isolation before describing execution as sandboxed. |
| Themes, Easy Mode, Diagnostics, Android/tablet/foldable polish | Partial / unaudited | Existing theme and diagnostics infrastructure exists. Preserve terminal and iMessage styles; inspect existing Easy Mode/diagnostics rather than duplicating. Physical device, foldable, accessibility and battery/RAM checks remain. |
| Memory/context/RAM efficiency benchmarks | Partial / unaudited | Existing memory budgeting, compaction, retrieval and model residency code exists. Need baseline and measured idle/peak RAM, TTFT, prompt processing, token speed, retrieval quality and answer quality before tuning. |
| Cross-platform/device validation and lower-priority requirements | Not verified | CI tests are not proof of behavior on physical Android phones/tablets or Windows user machines. Track each device-only scenario and limitation explicitly. |

## This batch: tool permission enforcement

- `stepChat.enabledToolsFor` now uses the shared conversation tool policy, so an assigned agent with an empty tool list cannot fall back to global app defaults during multi-step execution.
- Project tool capabilities remain defaults when a chat has no explicit tool list. Once the user saves a chat-specific list, including an empty list, project defaults are no longer silently re-added.
- Added unit tests for agent and project list behavior plus integration coverage that executes the actual step-chat flow and verifies disabled tools are neither offered nor called.
- Verification: targeted Jest passed (3 suites, 15 tests); ESLint passed for all changed source/tests; full `npx tsc --noEmit` passed.
- PR #46 is open; CI and automated review are outstanding.

## Attachment audit follow-up

- Re-traced the chat picker and Windows drop handlers through `Attachments.tsx`, `useDesktopFileDrop.ts`, the Electron `pathForDroppedFile` preload bridge, and `documentService.processDocumentFromPath`.
- Existing unit coverage exercises text/CSV/Office extraction, supported and unsupported formats, file-size limits, decoded names, and multi-file attachment IDs. Existing rendered coverage exercises attachment preview behavior. Electron's dropped-file unit test verifies only real file paths are granted.
- Verification in this checkpoint: 2 Jest suites, 22 tests passed; `node desktop/test/dropped-file-test.cjs` passed. This validates parser and path-authorization seams, not actual packaged Windows RNFS access or a user's picker/drop-to-model round trip. That remains a manual acceptance gap.
- No additional attachment code defect was confirmed from this trace, so no speculative change was made. Windows end-to-end file-type, unusual-path, persistence, and unique-sentence retrieval validation remains outstanding.

## Bank statement and Markdown conversion audit

- The regular document path converts CSV/Office content to Markdown tables when the setting is enabled; the statement tool independently returns a Markdown table preview and saves the full CSV, so the chat does not display the transactions as one comma-filled paragraph.
- `readStatementOnDevice` reads selectable PDF text first and sends pages with little/no text through device OCR. If the balance check is off or dated rows are unreadable, it retries with a loaded vision model and adopts that result only when the full reconciliation ties. If vision still cannot prove it, the original extraction remains and the failure is disclosed.
- The statement output already uses the requested five fields (MM/DD/YYYY, full description, guessed vendor/customer, guessed account/category, signed amount); code performs cent-exact row and balance calculations, while guess fields are labeled.
- Verification: statement parser/reader and CSV suites passed (2 suites, 37 tests), covering selectable and scanned pages, OCR fallback, an explicit vision re-read seam, exact columns, CSV escaping, completeness, and failure-to-tie reporting.
- Remaining test gap: no single integration test currently exercises `readStatementOnDevice`'s end-to-end OCR -> conditional vision retry -> accepted/rejected reconciliation decision with its runtime services. The runtime behavior has been traced statically and the lower seams are covered.

## Personal notes retrieval boundary (PR #45)

- `src/notes/corpus.ts` limits its global personal-chat index to ordinary, unfiled chats. Project conversations and private/PIN-protected conversations cannot enter this corpus.
- `src/notes/AskNotesScreen.tsx` explains that boundary to users.
- `src/services/memoryPrompt.ts` returns no About You/profile, saved facts, journal context, or agent memories for private, PIN-protected, sealed, missing, or mismatched chat scopes. Ordinary remote-model consent behavior remains unchanged.
- Added unit, store-to-corpus integration, rendered Ask-my-notes coverage, and assembled-prompt integration coverage for incognito/PIN cases.
- PR #45 remains separate and open; its review/CI status must be refreshed before merge.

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
- Further audit found writing-project actions gather all descendant documents and chats outside RAG retrieval. Their user-invoked folder summarization/book workflow is intentional functionality, but it currently has no per-child permission. Track this as a follow-up before calling project isolation complete. A rendered test for the project editor switch also remains. This batch is on PR #48 stacked on PR #47; it is not yet integrated.

## Parent-folder writing access follow-up

- Added `Project.shareContentWithParent` for a nested project's documents and chats used by folder-level writing actions. New projects default off; existing records without the field preserve established behavior. Project editing only shows the control when the project has a parent, and folder contents report whether the child shares upward.
- `writing/projectActions.scopeOf` now includes a nested branch only while every child on that path allows parent access. CPA-generated exam projects opt in because their study folder intentionally aggregates study material. Project hierarchy and CPA progress continue to use their own structural scope.
- Verification: 4 suites, 41 tests passed, including rendered project editor save, folder action scope, CPA hierarchy, and project tree; changed-file ESLint, full `npx tsc --noEmit`, and `git diff --check` passed.
- This follow-up is on a new branch stacked on PR #48; it still needs a PR and CI. Legacy child projects remain shared by default for compatibility and must be reviewed for a migration/consent strategy before tightening their default.

## Next priorities

1. Obtain automated review for PR #45–#48; address comments and merge only after repository gates are green. Review decisions remain empty.
2. Open and validate the child-to-parent sharing follow-up stacked on PR #48.
3. Audit background incognito persistence paths and remaining project-memory consumers.
4. Continue the rebrand audit without changing package/application IDs or data paths until compatibility and migration behavior are proven; keep following the master plan order.

## Known external validation limits

- No physical Android device was used for OCR, Vulkan/OpenCL, battery, foldable, voice or real cross-device sync testing in this checkpoint.
- No manual Windows attachment trial with a user document was performed here. CI shell/file-flow coverage is useful but narrower than the full attachment acceptance matrix.
- The visual redesign remains intentionally deferred by the user.

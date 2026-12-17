# Atlantis modernization status

This checklist tracks work against [`ATLANTIS_MODERNIZATION_MASTER_PLAN.txt`](./ATLANTIS_MODERNIZATION_MASTER_PLAN.txt). Status reflects checked repository or release evidence, not intent. `Partial` means some implementation exists but the full requirement is not validated.

## Current checkpoint

- Current checkpoint (2026-12-17): `main` holds PRs #53–#56, #58, #59 and #61 (#57 landed through #55). Each merged PR passed full core CI (typecheck, lint, module boundaries, settings index, full Jest); #56 also passed the packaged Windows self-test. Everything still needing real Windows/Android hardware is listed under "Device checks still open" below.
- Windows release: build 81 is published with installer, portable EXE and flash-drive ZIP at [atlas-windows-0.0.268-81](https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.268-81).
- Android: ARM64-only release build 584 is published at [atlas-584](https://github.com/coolchan03/Atlas/releases/tag/atlas-584), with a single APK.
- User constraint: use `D:\AI Projects\Atlas`; the visual redesign is explicitly deferred for discussion. Do not use P:.

## This batch: redact persistent app diagnostics

- `src/utils/appLog.ts` now applies the sharing redactor before a line enters the in-memory ring or persistent log file. On loading the prior-session tail, it also sanitizes and rewrites older retained entries before exposing them to the support report.
- `src/utils/explainError.ts` now recognizes Windows drive paths (including paths with spaces) and UNC paths, in addition to the existing token, email and POSIX path rules. Short diagnostic numbers remain available; long identifiers are masked.
- Added `__tests__/unit/utils/appLogPrivacy.test.ts` for new log lines, legacy log migration and useful numeric diagnostics. Focused privacy/support-report run passed: 4 suites, 19 tests. `npx tsc --noEmit`, changed-file ESLint and `git diff --check` passed locally.
- The app-log and error-redaction changes were committed and pushed as `430668333`. Existing logs are sanitized when the app next loads them; physical Windows/Android validation remains open.

## Follow-up: redact retained crash journals

- `src/utils/crashJournal.ts` now redacts each selected state-machine/error line and event before buffering it for disk. Reading older retained crash journals sanitizes and rewrites them before presenting them to the support report.
- `__tests__/unit/utils/crashJournalLaunches.test.ts` verifies a newly written path, token and email are absent when the prior-launch journal is read. Related release-journal and app-log tests passed: 3 suites, 9 tests.
- `npx tsc --noEmit`, changed-file ESLint and `git diff --check` passed locally. Native fatal reporting still needs real-device verification, including ensuring useful stack/engine context survives redaction.

## Follow-up: prevent development logger privacy bypass

- Audit found the `App.tsx` development logger wrapper continued writing directly to the in-memory debug viewer and dev-only disk logs even when the wrapped application logger suppressed private-session diagnostics.
- Added `src/utils/developmentLogTap.ts` and wired `App.tsx` through its guard so private/protected session log lines never reach any of those three sinks. Ordinary development diagnostics retain their existing behavior.
- `__tests__/unit/utils/developmentLogTap.test.ts` covers both suppression and ordinary logging. The combined privacy suites passed (4 suites, 11 tests); TypeScript, changed-file ESLint and `git diff --check` passed locally.
- Follow-up: development diagnostic text is also redacted for credentials, emails, and local file paths before it reaches the viewer or either file. The session marker no longer embeds the app's storage path. Existing debug-file rotation and development mirror tests pass (2 suites, 15 tests); TypeScript, ESLint and `git diff --check` pass. The lossless wire file remains dev-only and still needs a reviewed size/retention policy.

## Sensitive location reads require chat approval

- Audit finding: `my_location` can return precise coordinates and altitude but was classified as an ordinary read, so the model could invoke it without the chat's explicit approval.
- `src/services/tools/toolPolicy.ts` now classifies it as `sensitive-read`, which flows through the existing per-chat approval gate and tool-audit entry. The Tools screen approval switch now explains that it covers sensitive reads as well as writes and external actions.
- Added policy and integration regressions proving the location handler is not called before approval, then runs after approval and records the sensitive-read risk. Verification: 2 suites, 22 tests passed; TypeScript, changed-file ESLint and `git diff --check` passed.

## Scope Windows session permissions to Atlantis

- Audit finding: Electron's default-session permission callbacks approved media, location, clipboard and other capabilities for any requesting web contents. Atlantis's own clipboard read is called from the translator's explicit Paste button, and its other clipboard actions write only after user controls.
- Added `desktop/lib/sessionPermissions.cjs` and wired it into session setup. The existing permission allow-list now applies only when both the top-level app and the requesting main frame are at the exact `app://atlas` origin; requests and checks from external origins, subframes, unexpected app hosts/ports, and unknown permission names are denied. Clipboard paste on Atlantis's local origin remains supported.
- Added focused policy and session-handler integration tests for main-frame access and external/subframe denial. Full desktop suite: `npm --prefix desktop test` passed. This narrows cross-origin access; real packaged Windows permission and clipboard behavior still need device validation.
- Other reviewed consent paths: Windows `screen_look` and related screen-control tools require central per-chat approval plus the Windows screen-control setting; `clipboard_copy` is approval-gated. Voice recording and live camera are user-started UI flows with OS permission checks; live camera frames are documented as local-only and withheld from remote models. This source review is not a physical-device permission audit.

## Preserve prior edited document copies

- Audit finding: Word edits explicitly unlinked `name (edited).docx` before saving. Excel, PowerPoint and PDF edits wrote the same fixed `(edited)` path, which could replace an earlier result on a later call.
- Added `nextEditedCopyPath` and used it for all four edit formats. The first result keeps the familiar `(edited)` name; if it already exists, the new result gets `(edited 2)`, `(edited 3)`, and so on. Existing edited results and the original source are preserved.
- Each Office/PDF edit now also asks for approval for that individual change and shows the proposed text, cell values, or PDF operations before saving. Denying leaves the source and output files unchanged. This follows the per-chat tool permission gate, so both the app-level tool switch and the action-level confirmation must allow the change.
- Added unit coverage for preview bounds, available-name selection and concurrent reservations, plus integration coverage for approvals, declines and preserving a previous Word copy. Focused Word/Excel/PowerPoint/PDF edit suite: 6 suites, 16 tests passed; TypeScript, changed-file ESLint and `git diff --check` passed. Repeated-output behavior for all four formats uses the shared reservation helper; only Word has an end-to-end collision regression so far.

## Fail closed when exporting research reports

- Audit finding: `saveReportToProject` rejected incognito chats and kept PIN-locked content out of ordinary project text files, but it allowed a missing chat record to continue without verifying its privacy scope. A protected chat with an unusual `protectedBlob`-only state could also reach a plain project index.
- The export now refuses an unavailable source chat, private chat, protected chat into a plain-text project, and a protected project that has ciphertext without a verifier. A protected chat can only be saved into a project whose protected scope is present; the protected project-note path remains encrypted.
- Unit and integration regressions cover each refusal and verify the failure path does not write or index the report. Verification: 2 suites, 7 tests passed; changed-file ESLint passed. Full TypeScript check was running successfully to completion without diagnostics; complete CI remains pending.

## CI follow-up: regenerate settings search index

- CI on the location-approval commit found `src/search/settingsIndex.generated.ts` stale after the Tools screen label changed. Regenerated the checked-in index (`8727b4b15`) so the generated label matches its source. The latest commit needs a fresh full CI result before PR #53 can be considered ready.

## Requirements checklist

| Requirement | Status | Evidence / remaining work |
|---|---|---|
| Repository instructions and master plan read | Complete | `AGENTS.md` and the entire master plan read on this checkpoint. |
| Windows and Android chat attachment path, including parsing and large-document retrieval | Implemented; device check open | #41 fixed Windows file drops/routing; #43 added long-document retrieval; #44 added on-device OCR for scanned PDFs; #52 fixed durable-copy failures on Windows. Android `content://` picker handling now stages through `keepLocalCopy` and has persistence/retrieval integration coverage. General attachment initial-context OCR now detects sparse pages even in mixed selectable-text/scanned PDFs; the mixed-page regression passes locally. Earlier image-only OCR passed full CI [49917327090](https://github.com/coolchan03/Atlas/actions/runs/49917327090). A Windows drive-path picker regression test also passes locally. The dedicated bank statement tool already has per-page OCR and failed-tie vision re-read; generic attachments do not automatically escalate to vision or perform statement reconciliation. Still needs physical-device tests on Android and Windows for PDF, DOCX, TXT, CSV and XLSX, unusual paths, multiple/large files, retries, unique-sentence retrieval, and OCR quality. Large documents still start with bounded inline text and rely on the enabled document capability for later sections. 2026-12-17: empty extractions now fail visibly and earlier attachments stay visible on later turns (PR #54); UTF-16/Windows-1252 text, attachments up to 250MB paged, and files without an extension are fixed (PR #56). |
| Cross-device sync and pairing-code confirmation | Partial: code defects fixed (PR #61), device check open | Android native transport and the Windows desktop host bridge already existed. Audit found Windows availability incorrectly required the Android native module, and service events were wired through `NativeEventEmitter` instead of the Windows host's `onMessage` bridge. This follow-up uses the host bridge on Windows and adds a rendered regression proving the same confirmation code is displayed and can be declined. Follow-up source audit confirmed private conversations are omitted from snapshots and incoming private/PIN-protected records are excluded or kept sealed; sync merge/store/privacy tests passed (3 suites, 40 tests). Verify CI and test real Windows↔Android pairing and data sync on devices. |
| Android regular ARM64 APK from current code | Complete for packaging | Build 584 is published with a single ARM64 APK; physical-device install/use still needs validation. |
| Windows release from current code | Complete for packaging | Build 81 release is published with setup, portable and flash-drive assets. Physical user-machine validation remains. |
| Model test/load/close/switch lifecycle | Partial: fixes in PR #61, device trace open | The test screen uses `activeModelService`; model residency serializes heavyweight load/unload work, `nativeLoadGate` prevents overlapping late native initializers, and `loadGuard` quarantines a native configuration that previously crashed. Existing integration/unit coverage passes for model switching, failed-load state, sequential serialization and crash recovery (122 tests in the focused load-guard/native-gate/service run). The reported test-then-app-close behavior is not reproduced here; still needs a Windows device trace with the tested model/backend, close/relaunch, and a different model start. |
| Preserve private-chat persistence and prevent incognito retrieval | Partial | Merged PR #45 blocks project/PIN-protected chats from global Ask-my-notes and omits About You/profile, saved facts, journal context and agent memories from private/PIN prompts. Merged PR #51 filters ephemeral private-chat tool calls from global Tool Audit history. This branch fixes generated step progress persisted in Task Center without chat privacy metadata, and a global widget source exposing project/locked chat titles. Current audit found and fixes further paths: older/crafted encrypted backups could restore `isPrivate` chats; overnight compaction could persist incognito chat IDs; unsent ChatInput drafts were saved in plaintext `AsyncStorage`; both realtime and fallback Whisper paths wrote transcript text into the persistent app log; and research-report exports could proceed when their source chat was missing or had an unrecognized protected scope. Continue auditing indexing, diagnostics, exports, sync and tool side effects; physical checks remain. |
| Project memory and retrieval isolation | Partial | Prompt memory scope checks the active conversation/project; PR #45 removes project chats from the global personal-notes index; merged PRs #48–#49 add explicit descendant document sharing and child-to-parent content sharing. This branch also scopes learned claims and claim conflict checks to their archived subject, and learned-knowledge answers to the active project. Still review every retrieval/index/export path and migrate legacy folder-sharing choices deliberately. |
| Bank statement to CSV: OCR, reconciliation, readable chat preview and compact CSV | Implemented; device validation open | Existing `statement_to_csv` uses selectable PDF text first, then offline device OCR on sparse/scanned pages; when the deterministic tie-out fails or text is unreadable, it re-reads page images with a loaded vision model and only replaces the first read if the vision result ties. It checks transaction totals against opening/closing balances, reports unresolved errors, shows a Markdown table in chat, and writes the requested five CSV columns: date (MM/DD/YYYY), full description, guessed vendor/customer, guessed account/category, signed amount. Audit found the attachment lookup used the currently open chat, not the originating chat; local fix binds it to the conversation ID passed through the tool handler and refuses to borrow the active chat when no scope is supplied (9 statement-tool tests pass). Physical bank-statement samples, OCR quality and Windows/Android use remain unvalidated; the follow-up needs full CI after its merge conflict is resolved. |
| Permission presets and operation previews for sensitive writes and reads | Partial | Central tool policy/approval infrastructure exists. Merged PR #46 fixes two confirmed tool-list bypasses. PR #53 updates the approval-switch integration test to use `manage_document`, checks writes are refused when approval is off, and adds line-level before/after previews for text-file writes with stale-preview detection. It gates `my_location` behind chat-specific approval as a `sensitive-read`, scopes Electron grants to the app's main frame, adds per-action previews/approval for Office and PDF edits, and preserves earlier edited copies. Still verify every destructive/file/network and personally sensitive read path uses central enforcement, and determine whether any model-facing delete/move operations need a richer before/after preview.
| Atlantis identity, with Atlas as the offline emergency agent | In progress | PR #50 is merged into `main`: app labels, desktop product name, web metadata and the approved icon are updated while preserving app IDs, storage paths, deep links and release tags. A follow-up sweep updates missed visible labels and product text. Remaining: validate the full string sweep and platform builds, Windows installed-upgrade/portable behavior, and Atlas emergency-agent behavior. |
| Agent/tool/skill consolidation and discovery | Implemented; device check open | Added a switchable Installed skills capability. When enabled, the model sees a bounded list of enabled skills and can load one skill's bounded instructions/relevant references. The activation tool is read-only and grants no other tool permissions. PR #55 makes one skill lookup (`findChatSkill`) serve the prompt note, `activate_skill` and `work_in_steps`, covering installed skills plus the chat's agent and project kind; slash suggestions list them too. A test proves specialist tools and agents stay hidden until chosen. Every tool call goes through `runGatedTool`, enforced by `toolGateCoverage.test.ts` (PR #54). |
| Project templates, business practice workspace and roundtable | Implemented; device check open | A Business project type, CEO/CFO/HR/marketing/compliance/sales quick starts, project-wide overview/decision/action documents and project-only client/lead tracker exist on this branch. Business roundtables are saved to project metadata and completed transcripts to project chats. Structured client records use project metadata so project PIN encryption covers them. My Practice also retains its existing device-wide records; the Business project tracker is separate. Decision (PR #55, from #57): My Practice records stay device-wide until the person taps Move in a Business project, which merges them into that project's tracker (no copies, 500-client limit kept, project settings win). Accounting, Coding and Research templates added; Marketing plan and Compliance check starts added; Business project deadlines get phone reminders, never for a PIN-protected project, and a locked project's practice tool asks for the PIN. Device check: new project kinds and reminders on Windows/Android. |
| Windows desktop menus, panels, layout, search and session restoration | Partial | Native application menu exists (#40). User deferred visual redesign for discussion; do not claim the desktop UX overhaul is complete. Audit and document behavior before implementation. |
| Reusable widgets, artifacts, generated-code viewer and safe execution | Partial | Artifacts: versions, restore, compare, export (original format, Word for text/Markdown, code files with their own extension), source-chat links that hide private/locked chats, and a project pinned list (PRs #58, #59). Code viewer: file name, language, line numbers, colouring, fold, copy, find, save as a versioned code artifact, compare with the saved version, edit in Artifacts; one shared line diff (`utils/lineChanges`) replaces two copies. Execution: network block, navigation guard, size limits, timeouts and output caps (PR #54); on Windows code pages run from an in-memory `atlas-sandbox:` page (PR #56). Open: no single registry for inline/expanded/standalone widgets yet (fold into capability registry work); not yet shown on a device that code runners cannot read app files or exhaust memory, so execution is not called sandboxed. |
| Themes, Easy Mode, Diagnostics, Android/tablet/foldable polish | Partial / unaudited | Existing theme and diagnostics infrastructure exists. Preserve terminal and iMessage styles; inspect existing Easy Mode/diagnostics rather than duplicating. Physical device, foldable, accessibility and battery/RAM checks remain. |
| Memory/context/RAM efficiency benchmarks | Partial: header-based sizing in PR #61, device benchmark open | Existing memory budgeting, compaction, retrieval and model residency code exists. Need baseline and measured idle/peak RAM, TTFT, prompt processing, token speed, retrieval quality and answer quality before tuning. |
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

## This batch: explicit tool disable behavior (PR #46)

- `stepChat.enabledToolsFor` now uses the shared conversation tool policy. An agent with an explicitly empty tool list cannot fall back to app defaults during multi-step execution.
- Project capabilities remain defaults when a chat has no explicit list. A saved chat-specific list, including an empty one, no longer silently re-adds project defaults.
- Added unit and integration tests confirming disabled tools are absent from offered tools and are not called.
- PR #46 is merged after CI passed; its status-file conflict was resolved against the then-current main branch.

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
- Further audit found writing-project actions gather descendant documents and chats outside RAG retrieval. PR #49 adds the explicit child-to-parent permission for that workflow; its unit and rendered project-editor coverage are merged. Keep auditing other retrieval and export paths before calling project isolation complete.

## Parent-folder writing access follow-up

- Added `Project.shareContentWithParent` for a nested project's documents and chats used by folder-level writing actions. New projects default off; existing records without the field preserve established behavior. Project editing only shows the control when the project has a parent, and folder contents report whether the child shares upward.
- `writing/projectActions.scopeOf` now includes a nested branch only while every child on that path allows parent access. A visited set bounds traversal for malformed imported/synced project cycles. CPA-generated exam projects opt in because their study folder intentionally aggregates study material. Project hierarchy and CPA progress continue to use their own structural scope.
- Verification before merge: 4 suites, 41 tests passed across project editor, folder action scope, CPA hierarchy and project tree; after the cycle guard, the focused folder action suite, ESLint and full TypeScript check passed. PR #49 is merged. Legacy child projects remain shared by default for compatibility and need a migration/consent strategy before tightening their default.

## Attachment persistence across Windows restarts (merged PR #52)

- Audit finding: `DocumentService.savePersistentCopy` treated a rejected or incomplete copy as success and fell back to the picked source URI. On Windows that URI can refer to an external-drive file granted only for the current desktop process, so a chat could look ready but lose access after the app restarted.
- Changed `src/services/documentService.ts` to require the durable copy to exist and to fail processing with a retryable user-facing error if copy/verification fails. Partial destination files are removed; the original temporary copy is still cleaned up by the existing `finally` path.
- Added unit coverage for copy rejection and for a copy operation that resolves without producing a destination. Added `desktop/test/attachment-durability-test.cjs`, which copies a uniquely marked file from a path containing spaces, reloads the desktop filesystem module to simulate a fresh process, verifies the app-data copy remains readable, and confirms the old external grant is gone.
- Verification: 3 focused Jest suites passed (164 tests); the complete desktop test suite passed. TypeScript, changed-file ESLint and `git diff --check` passed. PR #52 merged to `main` as `dae2de0d8` after both core checks passed.

## Incognito task retention and global widget source audit (current branch)

- Audit finding: `runStepsInChat` wrote step titles, stages, model names and errors to the globally persisted Task Center store without marking private/protected chat scope. `recentChatTitles` exposed project chat titles and did not filter locked/sealed chats; filtering only `isPrivate` was insufficient.
- `src/services/stepChat.ts` now marks tasks from private, PIN-protected, protected-project or unknown chats as session-only. `src/tasks/taskRegistry.ts` keeps those tasks visible during the current session but excludes them from persistence, and migrates away legacy persisted `Working through steps` entries that cannot be safely attributed to a chat.
- `src/widgets/canvas/canvasSources.ts` now limits the global recent-chat source to ordinary, unfiled, unarchived chats; project, incognito, locked and sealed chat titles are excluded.
- Added regressions in task registry, step-chat and widget source tests. Verification: 3 focused Jest suites passed (22 tests); changed-file ESLint, full TypeScript and `git diff --check` passed. GitHub validation is pending after the PR is opened.

## Incognito persistence hardening follow-up

- Implemented additional P0 privacy boundaries across coding tasks, file undo, reply-feedback learning and remote-send history. Private/protected/unknown chats cannot read or write the shared fallback coding memory, retain a file draft in the task registry, save old file contents to durable undo history, or add reply excerpts to global feedback rules. Private remote-send metadata remains visible during the active session but is filtered out of persistence.
- Ordinary project chats are also excluded from global reply-feedback learning; moving a personal chat into a project removes prior excerpts. Deleting or protecting a chat removes related global excerpts and remote-send metadata. Bank-statement CSV writes now propagate their conversation scope.
- Added end-to-end regressions to coding memory, device file tools, reply-feedback storage/UI and remote-send history. Verification: 5 integration suites / 20 tests passed; full `npx tsc --noEmit` passed; `git diff --check` passed. Changed-file ESLint initially identified the 500-line limit in `chatStore.ts`; removed one blank line and rerunning lint before commit.
- GitHub's first full run caught two older tool-dispatch mocks that expected the legacy boolean argument to `write_file`; those test doubles were updated for the scoped options object. The two affected suites then passed (25 tests total). Later full runs were superseded by commits; see the current checkpoint for validation of the latest head.

## Model-directed installed-skill activation (pushed in PR #53)

- Added the switchable `activate_skill` read-only capability. With it enabled, the chat prompt lists enabled skill names and concise descriptions; the model can request one by exact name and receives only its bounded instructions plus matching reference passages. The skill tool cannot enable or invoke any other tool. Disabled skills, unknown skills and missing chats are rejected.
- Added an Installed skills permission group, wired skill activation into the capability filter, and updated the Skills screen explanation. Existing automatic skill matching and `/skill-name` commands remain available.
- Added unit coverage for catalog visibility, permission-group enable/disable and relevance filtering, plus an integration test that loads a skill/reference and rejects a disabled skill. Focused verification: 5 suites / 31 tests passed; TypeScript passed; ESLint and `git diff --check` passed. Commit `f81be5711` is part of the open PR #53 branch; latest-head CI is tracked in the current checkpoint.

## Business project workspace and lead tracking (pushed in PR #53)

- Added a Business project type with role-specific quick-start chats (CEO, CFO, HR, business-team roundtable, sales pipeline) and project setup files for overview, decisions and owned actions. New project documents are indexed through the existing project knowledge base.
- Reused My Practice clients, deadlines, time, invoice, intake, letter and pricing UI inside the Business project page. Personal practice stays in its existing store; a Business project's structured data is stored on its Project record, so the existing project PIN/encryption path covers it. The chat tool is scoped to the current Business project, retains global personal use outside projects, and refuses calls from other project types or locked projects.
- Added project page navigation and project-chat role prompts. The existing dedicated Business team Roundtable includes CEO, CFO, HR, marketing, compliance and sales roles; sessions are now saved on the owning Business project in the later Roundtable batch below.
- Verification: 4 focused suites / 18 tests passed across project defaults/setup files, capability scoping and lead/client CRUD; full TypeScript passed before the final lint-only parameter refactor; changed-file ESLint passed with one existing nested-template warning in `ClientDetail.tsx`; `git diff --check` passed. The workspace changes are committed in `fa1718ad2`; project-scoped Roundtable persistence and capability picker follow-ups are in `1c660cc35` and `4c8535b5b`.

## Project-scoped autonomous learning retrieval (current branch)

- Audit finding: learned-knowledge answers read claims across every learning subject, even when a chat supplied a project ID. Claim ingest also compared reports from projects on the same topic, allowing unrelated projects to create false conflicts or share supporting sources. Legacy claims without an archived owner were included in every project-scoped read.
- `src/learning/askLearned.ts` now selects only learning subjects assigned to the active project; ordinary chats see only global learning subjects. It retrieves claims through the selected subject's archived reports. `knowledgeDb.ts` scoped claim queries now exclude unarchived legacy data, whose owner cannot be inferred safely. `claimIngest.ts` scopes duplicate and contradiction checks the same way; the Judge passes its subject ID. Practice recall, conflict scheduling/stale-conflict cleanup, manager metrics, learning progress and exam claim counts now use the same subject scope.
- Added regressions for project/global learned answers and same-topic claims across project subjects.
- Verification: combined learning and relevant store tests passed (58 suites, 383 tests); full `npx tsc --noEmit` passed. Changed-file ESLint has no errors (two nested-template warnings in existing learning integration test code), and `git diff --check` is clean. Earlier CI on this follow-up was superseded by later pushes; the current checkpoint tracks latest-head CI.

## Global personal-memory project boundary (current branch)

- Audit finding: `considerConversationMemory` excluded private and PIN-protected chats but still proposed preferences from ordinary project chats into the global About You memory queue. This allowed details from one project to affect unrelated conversations.
- Project-backed chats now stay out of global auto-memory; ordinary unfiled chats retain existing behavior. No implicit project-memory promotion is added.
- Regression in `__tests__/unit/stores/autoMemory.test.ts` verifies protected and ordinary project chats are excluded while an unfiled preference is proposed. Focused suite: 1 suite / 3 tests passed; changed-file ESLint and diff check passed. Full validation of integrated PR changes is tracked in the current checkpoint.

## Autonomous learning loop audit

- The existing loop is substantial and should be preserved: Learner/Judge/Manager roles, held-out application exams in baseline/source/memory modes, evidence and deterministic gates, spaced recall with deterministic grading, failure diagnosis/re-study, bounded topic-relevant working context, source provenance, interruption checkpoints, and model/resource controls are already present.
- Existing fast-memory-like layer: the per-topic playbook selects bounded procedural strategies/examples and scores them from report outcomes; hot knowledge cards are views of the provenance-rich claim/finding stores, not independently trusted summaries. Existing slow-memory-like layer: full reports, claims, evidence, history, contradictions, experiences, and procedures.
- Learning retrieval now scopes claims, evidence and contradictions by subject. This follow-up extends the same boundary to experience records, unverified procedures and scored playbook lessons: each learner selects, writes, scores and curates only its own lessons even when another project uses the same topic. Project bundles now export only the selected subjects' procedural memories, preserving their subject IDs on import; older JSONL records remain compatible and default to global/legacy scope.
- Knowledge schema v4 adds `subject_id` to those three existing tables with an additive transaction migration. Existing records remain intact in the built-in General subject, matching their former globally shared behavior; no project ownership is guessed from topic. Added migration coverage and unit/integration tests for same-topic isolation, scoring, curation, project-scoped export and round-trip import. Full learning validation passed 57 suites / 374 tests; changed-file ESLint passed with one existing nested-template warning; TypeScript passed.
- Still missing against `docs/design/AUTONOMOUS_LEARNING_ARCHITECTURE.md`: fidelity-checked consolidation of verified claims into concise fact summaries with source-version links; a measured multi-variant promotion gate; automatic A–G benchmark harness; priority scoring; and a complete task lifecycle ledger. Current exams measure whether approved stored memory/sources help, but do not by themselves prove each memory change helped.
- `docs/design/LEARNING_ARCHITECTURE_AUDIT.md` remains the detailed gap map. Build on the existing provenance-rich claims, playbook and knowledge-card views; avoid duplicating memory structures without a demonstrated retrieval need.

## Consolidated document capability (pushed in PR #53)

- Replaced the model-facing split across file read/write/open, attachment read, Office/PDF edit/create, CSV read and PDF create with one `manage_document` capability. Its actions cover reading workspace files and chat attachments, opening files, saving text, editing supported formats and creating Word, spreadsheet, presentation and PDF documents. Existing format implementations remain the back-end; legacy handlers stay registered for stored compatibility but their schemas and picker entries are hidden.
- Saved app, agent and chat tool selections migrate old document tool IDs to `manage_document`; project chats receive the unified capability by default. Attachment follow-up retrieval recognizes the consolidated capability. Document tools are task-relevant filtered. Reads are non-mutating; open, save, edit and create calls require the existing per-chat approval gate. Text file writes still show the existing path/content preview before creating or replacing files.
- Added behavior and integration coverage for old tool-choice migration, schema hiding, CSV/file routing, chat-scoped writes, empty-write refusal, attachment follow-up availability and approval behavior. Focused validation: 5 Jest suites / 37 tests passed; TypeScript, changed-file ESLint and `git diff --check` passed. The batch is pushed in `7cc4dc6fb` and its dispatcher follow-up is `284dec4b4`.
- The consolidation is committed and pushed in `7cc4dc6fb`; the dispatcher lint correction is pushed in `284dec4b4`. Later commits update the stale approval-switch test that expected the removed legacy `write_file` switch. Remaining validation: inspect format-specific preview and replacement behavior for PDF and Office writes, verify Windows attachment access with a unique sentence through model context, and run the broader relevant tool/project/attachment suites.

## Cross-platform Android attachment URI correction (pushed in PR #53)

- The shared chat attachment path passed Android `content://` URIs to `RNFS.copyFile`. The project already uses `@react-native-documents/picker`'s `keepLocalCopy` API for Android document URIs elsewhere, so the attachment path was inconsistent with the supported picker integration.
- `src/services/documentService.ts` now stages Android picker documents through `keepLocalCopy` into cache, validates the returned local-copy status, decodes its path, and cleans the temporary copy after parsing/persistent-copy completion. Ordinary attachments still require the existing verified durable copy; private chats still avoid persistent attachment storage.
- Added unit regressions for successful Android URI staging, cleanup on parse failure, and a picker-reported failure. Added an integration path that stages an Android `content://` URI, persists it, then reads its unique text through the chat attachment tool. Focused validation: 72 tests passed across document service, chat attachment retrieval, and prompt source-safety suites; the chat approval-switch regression also passes. TypeScript, changed-file ESLint, and diff checks pass.
- This confirms and fixes a real Android code-path defect, but does not prove it explains every reported Android/Windows attachment failure. Physical-device picker/storage checks and the full Windows acceptance matrix remain open.

## Scanned PDF initial-context OCR fallback (pushed in `e5cf8abf0`)

- Initial PDF conversion previously used only the native selectable-text extractor; OCR ran only when a later `read_attached_document` call fetched pages. The model could therefore receive empty attachment context for a scanned PDF before asking for page retrieval.
- Native selectable-text extraction remains the fast path. If it returns under 60 non-whitespace characters, the document service reads page text in bounded four-page batches and OCRs pages with little/no selectable text through the existing on-device reader. The resulting page-labeled text enters the normal Markdown conversion and context truncation path.
- Added regression coverage for an image-only scanned PDF; focused document and attachment retrieval tests pass (2 suites / 70 tests). Full CI [49917327090](https://github.com/coolchan03/Atlas/actions/runs/49917327090) passes on the parent checkpoint. This has not been validated on a physical device and does not implement a vision-based quality/confidence fallback.

## Model load test/close reliability audit (diagnosed, device reproduction open)

- The test screen loads through `activeModelService`, and screen-close cleanup waits for an in-flight test before unloading the test model and restoring the prior selection. Model operations share the global residency FIFO lock; the native load gate prevents a timed-out initializer from overlapping a subsequent engine load. `loadGuard` records/quarantines a configuration that previously crashed during native startup and covers crash recovery.
- Focused existing tests pass: active model service, native load gate and load guard (3 suites / 122 tests). This is code/test evidence, not a reproduction of the user's Windows crash. Need a Windows hardware trace using the exact model/backend, then close/relaunch and start a different model; do not claim the reported behavior fixed until that is validated.

## Learning prompt evidence boundary (pushed in PR #53)

- Manager and Judge prompts now place report-derived text, source excerpts, prior findings, stored lesson text, and manager notes in bounded escaped `<untrusted_data>` blocks. Injection-like sentences are filtered before wrapping. Manager directions and lesson suggestions are also filtered and bounded; directions must still pass the existing task-scope check before use.
- Added unit coverage for filtering, escaping wrapper tags, and size bounds. This is a prompt-boundary hardening step; it does not add verified-fact summaries, a multi-variant promotion gate, automatic A–G benchmarking, priority scoring, or a task lifecycle ledger.
- Focused source-safety tests pass. A broader learning-engine integration audit and the remaining learning architecture gaps are still required.

## Learning question and claim prompt boundaries (local follow-up)

- Audit found that pasted exam/question text and topic labels were inserted raw into the question-import model request. Model-written and manager-added study questions, judge/manager notes, report questions and stored claims also crossed into another role's prompt without a clear evidence boundary.
- Imported source fields now use escaped `<untrusted_data>` boundaries and explicit transcription instructions; normalized output restores escaped source characters. Learner-written questions, manager additions, notes, appeals, study questions, feedback and stored claims are wrapped before being sent to another role. Instruction-like text is filtered on reused AI-generated evidence paths.
- Focused import, learning-cycle and application-question validation passed (3 suites / 21 tests); full TypeScript passed; changed-file ESLint has 0 errors and one existing nested-template warning; `git diff --check` is clean. Fresh full GitHub CI for this follow-up is pending.

## Text-file replacement preview and stale-write guard (pushed batch)

- `deviceTools.writeFile` now presents a bounded line diff with removed (`-`) and added (`+`) lines before creating, appending to, or replacing a text file. It refuses proposed or existing files too large to preview safely.
- After approval, it rechecks that the file still exists in the same state and that existing contents match the preview. If the person or another process changed the file while the dialog was open, the model write is refused and must be reviewed again.
- Added device-tools integration coverage proving the replacement prompt shows removed/added lines and that a concurrent person edit survives unchanged. Focused integration suite: 13 tests passed; changed-file ESLint, TypeScript and diff checks passed. Pushed in `cf0144355`; check its CI result along with the sync follow-up.

## Windows cross-device pairing-code visibility (pushed in `4513ad479`)

- The Windows sync UI was hidden because `nearbyAvailable` required `NativeModules.AtlasNearbySync`, although Windows sync is provided by `atlasHost.nearby`. After correcting availability, the service also needed to register incoming events with the host bridge's `onMessage` subscription instead of Android's `NativeEventEmitter`.
- `nearbyAvailableFor` now recognizes Android with its native module and Windows with the desktop host. `NearbySyncService` selects the correct event subscription, and the error message names both supported hosts.
- Added a Windows-rendered regression that enables sync, requests an invitation, injects a pairing request through the desktop bridge, checks the displayed confirmation code, and exercises cancellation. Focused pairing suites passed (2 suites / 7 tests). Full typecheck, changed-file ESLint, focused Jest suites (2 suites / 7 tests), and `git diff --check` pass. The host adapter was extracted into `nearbySync/transport.ts` to keep the sync service within the repository line-count rule. Real Windows/Android device validation remains required.

## Incognito backup exclusion (pushed privacy batch)

- Audit finding: `portableStoreValue` protected PIN-sealed chats but passed ordinary records through unchanged, including conversations marked `isPrivate`. The live chat store's partializer already omits incognito chats, so ordinary current exports were filtered earlier; however, import did not independently reject an incognito record carried in an older or crafted encrypted backup, allowing it to be written into persistent chat storage.
- Backup serialization/import now drops `isPrivate` conversations at the shared boundary. Regression coverage verifies an incognito entry is omitted even from a contaminated export input and rejected when restoring an older encrypted backup.
- Verification: `__tests__/unit/services/lockedChatBackup.test.ts` passed (1 suite / 6 tests). Broader backup and privacy-path audit continues; this is not yet a complete incognito guarantee.

## Incognito background compaction isolation (pushed privacy batch)

- Audit finding: overnight compaction candidate selection included every conversation and persisted candidate IDs in `overnight-compaction-proposal`. A stale proposal could also be manually approved later. This retained session-only chat metadata and allowed a background job to process that chat.
- Proposal generation now excludes private, protected and unknown chat scopes using the shared session-only policy. Approval rechecks the scope before running, so a stale ID cannot bypass the check.
- On hydration, saved proposal IDs are pruned after chat, project and proposal stores finish loading. This removes private and deleted-chat IDs left by older versions while retaining valid ordinary proposals; it avoids pruning against an unhydrated chat/project store.
- Verification: `__tests__/integration/overnightCompactApproval.test.ts` passed (1 suite / 3 tests), including new-proposal exclusion, stale-approval refusal and migration cleanup. Full TypeScript, changed-file ESLint and diff checks pass. Continue auditing background scheduling and every other persistent metadata store.

## Incognito composer draft isolation (pushed privacy batch)

- Audit finding: `ChatInput` restored and wrote unsent drafts to the global plaintext `chat-drafts` AsyncStorage store for every conversation, even when `privateChat` was true.
- Private chats now skip draft recovery, clear any legacy saved draft, and do not persist new composer text. Switching the same mounted composer into or out of private mode clears its text; entering incognito also clears the prior key, including the shared new-chat draft key.
- Verification: `__tests__/rntl/components/ChatInput.draftRecovery.test.tsx` passed (1 suite / 5 tests), including legacy-draft cleanup, no persistence of newly typed private text, and transition cleanup. Full TypeScript, changed-file ESLint and diff checks pass. Continue auditing other composer/recovery paths.

## Transcript content removed from diagnostics (pushed privacy batch)

- Audit finding: both `whisperService`'s file fallback and `useWhisperTranscription`'s realtime callback logged the first 50 transcript characters. The app logger records these diagnostics persistently, so voice content could survive outside the chat privacy boundary.
- Both diagnostics now record only transcript length and capture state. Regression tests confirm sensitive sample text still reaches the UI callback but never appears in log output.
- Verification: Whisper service, realtime hook and composer suites passed (3 suites / 72 tests across the privacy batch); TypeScript, changed-file ESLint and `git diff --check` pass. Continue scanning all log and diagnostics sinks for user content.

## Additional model/voice content removed from logs (pushed in `4fa4abc8d`)

- The next diagnostics scan found that malformed lesson responses were logged with their first and last excerpts. Music fallback logs also included raw reply excerpts; the music trace kept excerpts and parser errors that repeated the model's response; and the hidden voice lab wrote its user-supplied test sentence into the persistent log report.
- Lesson and music diagnostics now retain lengths, structured failure reasons and a content-free response-shape label. The music score parser no longer quotes unparseable model text in errors. Voice-lab reports retain quality measurements and sentence-derived findings but omit the sentence itself.
- Regression coverage verifies a private sample response is absent from music diagnostics and that voice-lab output excludes its sample sentence. Full TypeScript and changed-file ESLint passed; both focused suites passed (2 suites / 9 tests). `git diff --check` passed. This scan does not establish that every error path throughout the app is content-free; continue auditing persistent logger sinks and error construction.
- The changes are pushed in `4fa4abc8d`. Full GitHub CI run [49904080372](https://github.com/coolchan03/Atlas/actions/runs/49904080372) was queued at this checkpoint; the previous full run [49901645770](https://github.com/coolchan03/Atlas/actions/runs/49901645770) passed for `cf13199e6`.

## Remote model error privacy (current follow-up)

- Audit finding: `fetchWithTimeout` and both streaming HTTP transports logged full server error bodies and propagated them through thrown errors. A local or remote server can echo parts of a prompt or request into an error body; callers may then log the error again. OpenAI-compatible stream errors also logged and propagated the full server message.
- HTTP errors now keep the status and response-body length, while the OpenAI-compatible provider keeps only protocol type/code and message length. No body/message text is written to persistent logs or surfaced through the provider error callback.
- Verification: the HTTP client and OpenAI-compatible provider suites passed (2 suites / 159 tests), including a sentinel check against thrown errors and app logs. Full TypeScript, changed-file ESLint and `git diff --check` passed. Existing providers may still receive arbitrary error strings from other non-HTTP/native layers, so the general error/log surface remains part of the audit.

## Endpoint and local-file diagnostic redaction (current follow-up)

- Audit finding: logs included full remote endpoint URLs (which may contain credentials or query tokens), attachment/document file paths and names, voice recording output paths, and requested URLs on web-read failures. These entries are included in the app's persistent shareable log.
- Endpoint logs now keep only protocol and host. Attachment/document and recording logs omit paths/names; read_url failures retain only the error class. Native PDF extractors now also omit path-bearing iOS diagnostics and return generic errors rather than paths or platform exception text. This preserves high-level diagnostics without copying user-specific locations or URL secrets into logs.
- Verification: the endpoint sanitizer has a regression for userinfo, path, query and fragment removal. Eight affected suites passed (8 suites / 262 tests), plus TypeScript, changed-file ESLint and `git diff --check`. Full CI [49901645770](https://github.com/coolchan03/Atlas/actions/runs/49901645770) passes on the combined privacy checkpoint. The app has many native and file-system error paths outside these specific sinks, which remain under review.

## Project-scoped Business Roundtables and capability discovery (pushed in PR #53)

- The Business project quick start now opens the existing six-role Business team Roundtable directly (CEO, CFO, HR, marketing, compliance and sales). It retrieves only topic-relevant project passages and uses the existing injection-filtered project evidence formatter; no new agent engine was added.
- Sessions are saved on the owning Business project, with a bounded history of eight. Protected project storage encrypts this metadata with the project's existing PIN. A completed CEO decision can be previewed and explicitly saved to the shared `Business decisions.md` knowledge document for other project chats.
- Individual capability switches are collapsed by default behind “Show individual capabilities”; permission groups remain immediately available. Chat-wide approvals now cover only tools the chat currently has enabled. Per-message relevance filtering still limits which enabled tool schemas are sent to the model.
- Verification: 7 targeted suites / 43 tests passed across the Business project quick start, Roundtable engine, project-session helpers, protected project encryption, tool picker and safe mode. TypeScript passed after fixing a test typing issue; changed-file lint and diff checks passed after the final persistence-status tweak. Manual Windows, Android and PIN-protected-device validation is still outstanding.

## Session-only chat generation boundary (pushed in `b2f88afae`)

- Audit finding: generation still read persistent learned lessons and expert knowledge for incognito chats; pasted GitHub files were copied to persistent scratch folders; Long run could be offered; deep research and generation retry could receive project scope; and context-overflow retry could persist a compacted summary.
- Session-only turns now skip learned/expert memory lookup, avoid writing pasted GitHub files to scratch storage, do not offer persistent Long run work, remove project scope from deep research and generation retry, and avoid context-overflow summary compaction. Both send and regenerate paths are covered. The subsequent audit below also closes the separate automatic-history-compression path.
- Added regression coverage for prompt/memory isolation, ephemeral GitHub copies and compaction behavior. The new private-chat test restores its shared learning-store fixture to prevent state leaking into later tests. The music parser test now asserts the sanitized error instead of the raw-response excerpt.
- Verification: affected Jest suites passed (5 suites / 147 tests); changed-file ESLint reported 0 errors (two warnings in the music test file); full TypeScript passed; `git diff --check` passed. Full GitHub CI [49909080566](https://github.com/coolchan03/Atlas/actions/runs/49909080566) passed. Continue auditing private-chat side effects, including tool persistence and background tasks.

## Session-only persistence and diagnostic sink follow-up (pushed in `e795da09f`)

- A second pass found that preemptive `autoCompress` could still save a summary during an incognito generation even though context-overflow retry was blocked. It also found private IDs and raw model/tool errors could reach app, release and crash diagnostics; step-based tools could receive a stale project ID from malformed conversation state.
- Private chats now skip preemptive saved-history compression; project scope is stripped from step-tool calls; tool calls carry the chat ID through the handler boundary. Generation-related IDs and errors are redacted, and the central logger plus release/crash journal omit diagnostic messages during private/protected generation. Private image-generation work also runs under the same diagnostic suppression scope.
- The persistent device-wide role runner (`start_role`, `role_status`, `answer_role`, `stop_role`, `needs_person`) is hidden and runtime-blocked in private/protected chats. Regression coverage includes auto-compression exclusion, private step-tool scope, role-runner isolation, redacted diagnostic IDs/errors, omission from release/crash journals, and private image-generation diagnostics. The full core suite and static checks passed in [49915051660](https://github.com/coolchan03/Atlas/actions/runs/49915051660); later additions are included in the pushed PR branch and are being checked on its rebased head. Continue auditing other persistence and diagnostic paths.

## Native PDF error-path privacy follow-up (pushed in `e4f00c90e`)

- Audit finding: iOS printed selected PDF paths, URL schemes and file-header bytes; native iOS/Android failures returned full paths or low-level exception messages through rejected promises.
- Both extractors now return generic, content-free errors, and iOS path/header diagnostics were removed.
- The existing PDF extractor bridge suite passes (1 suite / 6 tests). Android native compilation could not run because this machine has no Java/JAVA_HOME; Swift compilation and physical-device error-path validation are also outstanding. Fresh full CI for the preceding commit is still running.

## Android native model-path and error redaction (pushed in `ccfbc2fd5`)

- Audit found local model paths, runtime command/environment paths, directory entries, and raw filesystem exception text in Android image-engine logs or rejected promises. The shared `SafePromise` fallback also logged a rejected message if the React Native bridge had already shut down.
- Android image-engine diagnostics now omit those paths and exception details; UI rejections retain concise operation-level messages. `SafePromise` logs only the rejection code after bridge teardown.
- Diff whitespace checks and a focused source scan pass. Android compilation is unavailable because Java/JAVA_HOME is absent; native platform validation remains open.

## Mixed selectable-text and scanned PDF attachment OCR (pushed in `1bd6f38c7`)

- Audit found the general attachment path returned as soon as aggregate PDF text exceeded 60 characters. A PDF with readable pages and one or more scanned pages could therefore omit the scanned pages from initial chat context.
- Initial conversion now inspects native text page by page within the context budget. Fully selectable PDFs retain the original extracted text; sparse pages trigger page-labeled on-device OCR. Remaining pages stay available through bounded attachment retrieval.
- Validation: document service suite (67 tests), PDF learning/document suite (12 tests), scanned attachment rendered regression (1 test), full TypeScript, changed-file ESLint, and `git diff --check` pass. Physical device OCR quality and latency remain unverified.

## LiteRT native error and model-path redaction (local follow-up)

- Audit found the LiteRT native engine logged the local model path and passed raw exception messages from model load, media reads, generation, conversation reset, unload, and memory failures into logs or JS error events.
- Those diagnostics now keep operation names and exception classes while omitting file paths and exception contents. This keeps prompt/media details out of native logs and user-visible error callbacks.
- Source scan and whitespace checks pass. Native Android compilation could not run because Java/JAVA_HOME is absent; focused runtime/native validation remains open.

## iOS Core ML error-detail redaction (pushed in this follow-up)

- Audit found Core ML image-model failures exposed `localizedDescription` through persistent native logs, native events and JS promise errors. Framework errors may include model storage details.
- Core ML load and generation failures now send operation-level messages and log only the error class; successful behavior and model selection are unchanged.
- Source review and `git diff --check` pass. Swift compilation and on-device failure-path validation remain outstanding.

## iOS download manager diagnostic privacy (local follow-up)

- Audit found selected download parameters (URLs, filenames and destinations), temporary file paths, and low-level filesystem/network error descriptions in native logs and download-error events.
- Download diagnostics and error reasons now omit those values while preserving download IDs, byte counts and operation states. Functional payloads still include the paths the app needs to complete a download.
- Source scan and `git diff --check` pass. Swift compilation and on-device download/recovery validation remain open.

## Android download diagnostic privacy (local follow-up)

- Audit found Android download logs included remote URLs, local paths, filenames, Content-Range headers and raw exception text. Download manager promises could also return filesystem exception details.
- Worker diagnostics now retain IDs, byte counts, HTTP status and operation states while omitting URLs, filenames, local paths and raw exception messages. Download error callbacks and manager rejections use generic reasons; required functional download payloads remain unchanged.
- Focused source scan and `git diff --check` pass. Android compilation/device recovery validation remain outstanding because this environment has no Java toolchain.

## Attachment text that the model can actually see (branch `claude/audit-2026-12-17`, stacked on PR #53)

- Audit found two Windows attachment gaps. A document whose extraction returned only whitespace was marked Ready and then silently dropped from the model message, so the model answered as if it had read it. And document text was sent only with the turn that attached it; with tools off (the default), the model lost the document from the next turn on.
- Chat attachments now call `processDocumentFromPath` with `requireText: true`, so a file with no readable text fails visibly (with a retry) before any copy is kept. Any stored empty attachment is named to the model as unreadable instead of being omitted (`src/services/chat/attachmentContext.ts`).
- When no document tool is active, earlier attached documents are put back into the turns that carried them, newest first, within a quarter of the context window; anything cut or left out is labelled. With a document tool active, the existing attachment references are unchanged.
- Coverage: unit tests for readable-text detection, unreadable notes and the earlier-document budget; a generation-hook test that a unique sentence from an earlier attachment reaches the model on a later turn; document-service tests for the new rejection. Full core CI passed on `14d87a9e0` ([49938806827](https://github.com/coolchan03/Atlas/actions/runs/49938806827)). Device check still open: unique-sentence retrieval on a real Windows and Android build.

## Code execution network isolation (branch `claude/audit-2026-12-17`)

- Audit found the Python (Pyodide) and TypeScript compiler pages had no Content-Security-Policy, so model-written Python could fetch any address even though the prompts say the sandbox has no internet. The hidden code pages could also navigate to another address or open windows on Android, and on desktop the web WebView shim gave every page forms and pop-ups and ignored `javaScriptEnabled={false}`, so code previews ran scripts.
- Python and TypeScript pages now carry a policy that allows network access only to the engine CDN (`src/services/sandbox/isolation.ts`). The JavaScript playground also blocks form submission. All hidden code pages refuse navigation away from their inline page and new windows. On desktop, app-built iframes get scripts only, a preview with scripts off gets no scripts, and `desktop/lib/frameNavigation.cjs` stops inline frames from navigating to another site (browser frames are unaffected).
- Coverage: isolation unit tests, web shim sandbox-flag tests, the rendered Python host test now checks the navigation guard and policy, and `desktop/test/frame-navigation-test.cjs`. Full core CI passed on `67be62137` ([49940087850](https://github.com/coolchan03/Atlas/actions/runs/49940087850)). Device check still open: Python and TypeScript runs on Android and Windows with the new policy (first-run engine download included), since CI cannot load the CDN engines.

## Windows file paths with # and ? (PR #54)

- Audit found the desktop `fileUrl` cut a path at `#` or `?`, so a file named "Invoice #12.pdf" could not be opened or attached. `desktop/preload.cjs` now escapes both, and the web host's path normalising moved to `web/src/host/paths.ts` so it is testable. Device check: attach and open such a file on Windows.

## File tools kept out of app storage; every tool call gated (PR #54)

- `src/atlasTools/appPrivatePaths.ts` lists the app's own folders (models, databases, exports, undo copies, logs, project files); `deviceTools.resolvePath` refuses them for model-driven reads and writes. `open_file` now goes through the chat's work folder like the other file tools.
- `__tests__/unit/services/tools/toolGateCoverage.test.ts` fails if any tool execution path skips `runGatedTool` (kill switch, approval, audit, write-after-fetched-text refusal). Read-only drafting tools (book export, slides, digests) were checked: they return text only.

## Projects, skills and My Practice (PR #55, includes #57)

- See the project-templates and skills rows above. Tests: `projectTemplates`, `projectKindSkills`, `practiceProjectReminders`, `projectSkillSuggestions.rendered`, `projectTypes.rendered`, `moveDeviceRecords`, `practiceMoveRecords.rendered`. Full CI green on `c43a7f9`.

## Code runners and text attachments on Windows (PR #56)

- Root cause: the desktop window's CSP was inherited by `srcdoc` frames, so the playground, Python and TypeScript never ran on Windows. Pages are now served from `atlas-sandbox://page/<random id>` (in memory, 32 pages, 8MB each); the frame guard allows only srcdoc→sandbox and sandbox→sandbox. Every html page the app builds carries its own CSP (engine pages: CDN only; playground and previews: no network), so the change does not open network access. Python now loads imported packages, reads `input()` and returns stderr. Text decoding handles UTF-16 and Windows-1252. Full CI and the packaged Windows self-test green on `6be7840`.

## Code viewer, artifact sources and project pins (PR #58)

- `src/components/codeView/` replaces the plain code block: header with file and language, line numbers, collapse past 16 lines, find with highlighted hits, copy, and Save to Artifacts (refused for private chats by `assertPublicPin`). `ArtifactSourceLink` opens the chat an artifact came from; `projectPinnedItems` lists a project's pins and artifacts (12 newest). Full CI green on `15f4d44`.

## Code artifacts with versions (PR #59)

- Saved code becomes a versioned code artifact with compare and export as a code file with its own extension. Full CI green twice on `93a859c`. Device check: export file paths on Windows.

## Sync, model lifecycle, performance and upgrade (PR #61)

- Sync root cause: the incoming-request listener used `'nearbyMessage'` while Android and the Windows shim emit `AtlasNearbyMessage`, so the contacted device never answered in either direction. Also fixed: one pairing code for the same invitation on both screens, collision backoff (retry 1–6 s, poll 50–70 s), invitations survive backgrounding, re-pairing after a one-sided unpair (code still confirmed), Android `pair()` starts its server, `reuseAddress` before bind, up to 3 ranked LAN addresses on Windows invitations, refusal reasons logged without content.
- Models: load time limit scales with size (120 s + 60 s/GB, max 15 min); an abandoned load is not a GPU failure; crash records carry the build and clear after an update or a good load; Windows load progress follows llama.cpp's dot bar; a page reload or renderer crash stops the engines it started; PQ1_0/TQ1_0/TQ2_0 sizing fixed.
- Performance: KV cache and trained context read from the GGUF header; Diagnostics shows a performance block. Upgrade: read-before-write guard on persisted stores, draft cleanup, and the release also carries `Atlas-<build>.apk` so builds from before the rename can update in place.
- Full CI, Android unit tests and Windows shell tests green on `66c299d`. Device checks: Windows firewall prompt for port 47839, clock skew over 5 minutes, sync while minimized, 30 GB+ model GPU limits, upgrade into the renamed install folder.

## Device checks still open

None of these can be proven in CI; they need Alex's Windows PC and Android phone. The one-sitting test script and the plan for the rest are in [`DEVICE_TEST_SCRIPT.md`](./DEVICE_TEST_SCRIPT.md).

- Attachments: PDF (text, scanned, mixed), DOCX, XLSX, CSV (UTF-8, Excel "Unicode Text"), TXT, a 20MB log, a file with no extension, a name with `#`; ask about a unique sentence on a later turn.
- Python and TypeScript runs on Windows and Android (first run downloads the engine), including a blocked fetch.
- Windows↔Android pairing both ways, transfer, decline, private/PIN content excluded, Windows firewall prompt, sync while minimized.
- Model test → close → relaunch → second model on Windows, with the backend and RAM noted.
- RAM, first-token time and token speed baselines on both devices.
- New project kinds, Business deadline reminders (none for PIN projects), Move records.
- Installed upgrade from build 81 / 584 keeps data; portable build runs.
- Tablet/foldable resize, keyboard, themes, Easy Mode, Diagnostics.

## Next priorities

This is the remaining work in dependency order. `Complete` below means code and automated coverage are in the repository; `device check` means real Windows/Android hardware is still required. Work in integrated batches: inspect one boundary, implement the full behavior, add focused regressions, run TypeScript and changed-file lint, then rely on the PR's full CI before moving on. Bundle related changes so the full CI/build matrix is not rerun after every small edit.

1. **Done: PR #53 and #54 landed.** ~~Finish and land PR #53.~~ Wait for the latest core CI check; fix any failing jobs on the same PR, recheck the approval preview/tool-disable cases, and merge only after the latest head is green. No hardware-only claim should be inferred from this CI.
2. **Code side done (PR #54); keep auditing new paths.** Complete P0 privacy and permission audit. Trace incognito/PIN-protected data across stores, archives/backups/migrations, memory and retrieval, search/indexes, logs/crash reports, sync/tombstones, exports, queued/background work, and indirect tool calls. Add negative tests for cross-chat/project access. Then audit every write/delete/move/network action and sensitive read against the central permission policy; validate the new origin-and-main-frame scoped Electron permission behavior on Windows, and fill gaps in previews, stale-target checks, action history, and approval-off behavior. Existing fixes are listed above; remaining review is not proof of complete isolation.
3. **Run attachment acceptance on both platforms (device check).** Cover PDF with selectable text, scanned and mixed-page PDF/OCR, DOCX, XLSX, CSV and TXT; multiple files; large documents; spaces/unusual paths/external drives; picker permission expiry; restart persistence; retry/error states; and retrieval of unique sentences by the model. For statement CSV, include real bank samples and verify OCR completeness, exact reconciliation, Markdown preview and exported columns. Record device/OS/build and outcome for each case.
4. **Code fixes in PR #61; device check open.** Verify Windows↔Android sync end to end (device check). Pair both directions; confirm the same code is shown and declines work; test reconnect, transfer progress, conflict handling, deletion/tombstones, locked/private content exclusion, and credential changes. The current tests exercise the Windows host bridge and UI with mocks only.
5. **Code fixes in PR #61; device trace open.** Reproduce model test → close → relaunch → different model (device check). Capture engine/backend, RAM, logs, and child-process shutdown on Windows; repeat on Android where applicable. Cover cancel during load/generation, repeated test, app close, restart recovery and switch to a second model. Tighten lifecycle code only when the trace identifies the remaining failure.
6. **Done in code (PR #55); device check open.** Finish capabilities and project workflows. Audit duplicate tools/skills/agents and consolidate shared execution/permission plumbing without rebuilding working utilities. Verify skill discovery/activation, hidden-by-default specialized tools, Business project CEO/CFO/HR/marketing/compliance/sales starts, project memory, roundtable persistence and lead tracking. Decide and document whether the existing device-wide My Practice records should migrate into the Business project's tracker before combining them.
7. **Close Atlas emergency-agent migration.** Verify Atlantis as the visible app identity on Windows, Android, web metadata and onboarding while keeping Atlas directly reachable offline with Off-Grid Mode and Offline Library. Check package IDs, existing storage paths/data, app upgrade, portable install, and no broken links before releasing identity changes.
8. **Sizing fixes and Diagnostics block in PR #61; measurements open.** Measure and tune context, retrieval and RAM. Establish repeatable idle/peak RAM, TTFT, prompt processing, generation speed, retrieval accuracy and answer-quality baselines on representative Windows/Android hardware. Then optimize the measured bottlenecks (context budgeting/eviction, cache/index behavior, lazy loading/concurrency) and rerun the same measurements. Do not claim efficiency gains without before/after measurements.
9. **Mostly done (PRs #54, #56, #58, #59); widget registry and device check open.** Audit widgets, artifacts, code view and execution safety. Network isolation of the code pages is now enforced (see above); device runs of Python/TypeScript remain. Still verify inline/expanded widgets, project pinning, artifact versions/references/export, generated-code viewer controls, and sandbox filesystem/network/resource isolation. Fix actual integration gaps; do not label code execution sandboxed unless isolation is demonstrated.
10. **Validate platform polish and existing themes (device check).** Test Windows installed and portable builds; Android touch/keyboard/battery behavior; tablet/foldable resize and panes; accessibility, reduced motion and themes; Easy Mode and Diagnostics Center. Preserve existing terminal/iMessage appearances and refine existing systems instead of duplicating them.
11. **Discuss and complete the deferred desktop visual redesign/rebrand polish.** This remains last by the user's direction. After functional/device work, agree the desktop-specific layout and professional visual direction, then implement and verify menus, panes, search, shortcuts, session restoration, app icon/name and Atlas emergency entry points across platforms.
12. **Final integrated audit and release.** Run full CI, Android regular single-APK build, Windows installer/portable package, upgrade/install checks and regression suite; update this document with exact commits, artifacts, tests, device matrix, and explicit limitations. Publish only after the release contents match the validated source.

## Known external validation limits

- No physical Android device was used for OCR, Vulkan/OpenCL, battery, foldable, voice, or real cross-device sync testing in this checkpoint. The Windows pairing-code regression uses a mocked desktop bridge and does not establish real radio/network interoperability.
- No manual Windows attachment trial with a user document was performed here. CI shell/file-flow coverage is useful but narrower than the full attachment acceptance matrix.
- The visual redesign remains intentionally deferred by the user.

# Atlantis modernization status

This checklist tracks work against [`ATLANTIS_MODERNIZATION_MASTER_PLAN.txt`](./ATLANTIS_MODERNIZATION_MASTER_PLAN.txt). Status reflects checked repository or release evidence, not intent. `Partial` means some implementation exists but the full requirement is not validated.

## Current checkpoint

- Current development branch: `fix/model-test-lifecycle`, stacked on PR #46. PR #45 is merged; PR #46 has a fresh CI run pending after its checklist conflict was resolved. PRs #47–#50 remain open.
- Windows release: build 81 is published with installer, portable EXE and flash-drive ZIP at [atlas-windows-0.0.268-81](https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.268-81).
- Android: ARM64-only release build 584 is published at [atlas-584](https://github.com/coolchan03/Atlas/releases/tag/atlas-584), with a single APK.
- User constraint: use `D:\AI Projects\Atlas`; the visual redesign is explicitly deferred for discussion. Do not use P:.

## Requirements checklist

| Requirement | Status | Evidence / remaining work |
|---|---|---|
| Repository instructions and master plan read | Complete | `AGENTS.md` and the entire master plan read on this checkpoint. |
| Windows chat attachment path, including document parsing and large-document retrieval | Partial | #41 fixed Windows file drops/routing; #43 added long-document retrieval; #44 added on-device OCR for scanned PDFs. Windows packaged shell and real small-model startup checks passed in CI. Still needs end-to-end Windows user testing with PDF, DOCX, TXT, CSV and XLSX, unusual paths, multiple/large files, retries, persistence and unique-sentence retrieval. |
| Android regular ARM64 APK from current code | Complete for packaging | [Build 584](https://github.com/coolchan03/Atlas/releases/tag/atlas-584) is published with a single ARM64 APK; CI's Kotlin compile, release APK build, size, native runtime and release identity gates passed. Physical-device install/use still needs validation. |
| Windows release from current code | Complete for packaging | [Build 81 release](https://github.com/coolchan03/Atlas/releases/tag/atlas-windows-0.0.268-81) is published with setup, portable and flash-drive assets. CI verified packaged startup, bundled llama-server response, and device-sync page flows. |
| Preserve private-chat persistence and prevent incognito retrieval | Partial | Chat persistence excludes private chats; tool audit/approvals and note corpus have privacy filters. PR #45 fixes global Ask-my-notes admission of project/PIN-protected chats. Follow-up audit also found and fixes persistent About You profile fields reaching incognito/PIN chats through the system prompt; unit + assembled-prompt integration coverage added. Still audit background jobs, exports, backups, indexing, sync, diagnostics and tool side effects for bypasses. |
| Project memory and retrieval isolation | Partial | Prompt memory scope checks the active conversation/project; this checkpoint removes all project chats from the global personal-notes index. Need review every retrieval/index/export path and add intentional shared-library permission flow. |
| Permission presets and operation previews for sensitive writes | Partial | PR #46 fixes an explicit-disabled-tools fallback in multi-step chat and preserves intentionally empty chat tool lists. Central policy/approval and audit infrastructure exists. Verify every destructive/file/network/tool path uses central enforcement and previews show before/after diffs. |
| Atlantis identity, with Atlas as the offline emergency agent | In progress | PR #50 updates app labels, desktop product name, web metadata and icons while preserving app IDs, storage paths, deep links and release tags. Remaining: PR CI, a complete visible-string audit, platform build validation, Windows installed-upgrade/portable validation and Atlas emergency-agent behavior. |
| Agent/tool/skill consolidation and discovery | Partial / unaudited | Existing registries and capability-specific modules exist. Need inventory duplicates, classify tools vs skills vs agents vs project resources, and improve discoverability without rebuilding working utilities. |
| Project templates, business practice workspace and roundtable | Partial / unaudited | CRM, roles, business tools and project support exist. CEO/CFO/HR roundtable defaults, lead tracking and project-wide memory need requirement-by-requirement runtime verification. |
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

## This batch: explicit tool disable behavior (PR #46)

- `stepChat.enabledToolsFor` now uses the shared conversation tool policy. An agent with an explicitly empty tool list cannot fall back to app defaults during multi-step execution.
- Project capabilities remain defaults when a chat has no explicit list. A saved chat-specific list, including an empty one, no longer silently re-adds project defaults.
- Added unit and integration tests confirming disabled tools are absent from offered tools and are not called.
- CI passed on PR #46 before the privacy PR merged. The merge exposed an `ATLANTIS_MODERNIZATION_STATUS.md` conflict; this update retains PR #45's current status and adds the #46 audit evidence. A fresh CI run is required after this rebase.

## Model-start lifecycle audit checkpoint

- The text-model test screen loads through `activeModelService`; public text load/unload operations use the shared FIFO `modelResidencyManager` lock. Windows llama-server tracks children and awaits termination in `stopChild` on unload/shutdown (#42). This confirms protections exist, but does not reproduce the user's model-test/close/new-model failure.
- Confirmed screen bug: rerunning a completed model test replaced the saved prior model ID with the test model itself, removing the “switch back” path. Leaving the screen during a test only marked it cancelled; an in-flight generation continued and the test model remained resident.
- `src/screens/ModelTestScreen.tsx` now preserves the original model across repeat tests. On screen teardown during a test, it stops only the test's active text engine, unloads the test model if it is still selected, and restores the prior selection. If another model has taken over, teardown leaves it alone.
- Added integration coverage in `__tests__/integration/screens/textModelTestFlow.test.tsx` for repeating a test, unmounting during native model loading, interrupting generation, releasing the test model, and restoring the previous selection. Verification: 11 tests passed; ESLint and full `npx tsc --noEmit` passed.
- Windows app-close/relaunch and rapid test/close/switch still need packaged runtime validation; this screen fix does not establish that child-process shutdown is the only possible cause of the user's report.

## Next priorities

1. Finish the #46 merge conflict update and pass fresh CI, then align and complete the stacked #47–#49 changes.
2. Pass CI and continue the Atlantis rebrand on PR #50, including visible-string and installed-upgrade audits.
3. Audit other cross-scope retrieval and persistence paths against incognito/project isolation; fix confirmed leaks with tests.
4. Continue through the master plan; do not treat this checklist or a CI pass as completion of the entire app audit.

## Known external validation limits

- No physical Android device was used for OCR, Vulkan/OpenCL, battery, foldable, voice or real cross-device sync testing in this checkpoint.
- No manual Windows attachment trial with a user document was performed here. CI shell/file-flow coverage is useful but narrower than the full attachment acceptance matrix.
- The visual redesign remains intentionally deferred by the user.

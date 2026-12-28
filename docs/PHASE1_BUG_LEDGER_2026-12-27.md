# Phase 1 bug ledger (2026-12-27)

Build for every record: base `c0fca44ea3d9993b38e988717b73ae4ccc0861f9` (Atlas 0.0.607 line) plus the Phase 1 working tree on `feat/phase-1-reliability`.
Environment for every record: Linux VM, Node 24.22.1, static source inspection and Jest/React Native Testing Library. No physical Android phone, Windows PC or real browser was available. No personal data is included.

| ID | Item | Severity | Summary | Regression tests |
|---|---|---|---|---|
| AG-01 | New agent chat cannot scroll | P1 | P1 per plan. Composer unreachable with the agent cards above the list. | `__tests__/rntl/screens/ChatScreen/agentChatIntro.rendered.test.tsx`, `__tests__/rntl/screens/ChatScreen.test.tsx`, `__tests__/unit/workcenter/workPermit.test.ts`, `__tests__/integration/agents/workPermit.rendered.test.tsx` |
| CHAT-02 | Working area and reply density | P2 | One compact status strip; grouped messages with one menu; real stages. | `__tests__/unit/screens/ChatScreen/statusStrip.test.ts`, `__tests__/rntl/screens/ChatScreen/statusStrip.rendered.test.tsx`, `__tests__/unit/chats/messageGroups.test.ts`, `__tests__/rntl/components/ChatMessageGrouping.rendered.test.tsx`, `__tests__/rntl/components/ChatMessage.test.tsx`, `__tests__/unit/utils/modelRuntimeStatus.test.ts`, `__tests__/unit/screens/getDisplayMessages.test.ts` |
| HOME-03 | Oversized starter boxes | P2 | One divided starter list; extra templates behind See all. | `__tests__/rntl/components/guidedWorkflowsCard.rendered.test.tsx`, `__tests__/integration/guidedWorkflowsHost.rendered.test.tsx`, `__tests__/unit/design/homeStarters.test.ts`, `__tests__/integration/homeStarters.rendered.test.tsx` |
| PROMPT-04 | Make Improve prompt discoverable | P2 | Improve prompt in the composer menu and editor for every nonempty draft; image presets; preview with stale-draft guard. | `__tests__/unit/promptImprove.test.ts`, `__tests__/rntl/components/ImprovePrompt.rendered.test.tsx`, `__tests__/rntl/components/ChatInput.test.tsx`, `__tests__/integration/image/appliedPromptSkipsEnhancement.test.ts`, `__tests__/unit/answerFirstAndPrompt.test.ts` |
| MODEL-05 | Browser download escape route | P1 | Source facts, browser actions, validated import and pending rows; transactional import keeps the old file on failure. | `__tests__/unit/models/browserDownload.test.ts`, `browserImportValidation.test.ts`, `pendingBrowserImports.test.ts`, `browserImportPipeline.test.ts`, `__tests__/rntl/components/ModelSourcePanel.rendered.test.tsx`, `__tests__/unit/services/modelManager/scan.branches.test.ts` |
| NAV-01 | Global New Chat overlay | P2 | Overlay on every tab except Chats could start a chat from Tools; removed. | `__tests__/unit/navigation/initialTab.test.ts`, `__tests__/rntl/navigation/AppNavigator.test.tsx` |
| NAV-02 | Duplicate controls in Chats | P2 | Two New chat actions on an empty list; empty search/archive had no action; desktop FAB. | `__tests__/rntl/screens/ChatsListScreen.test.tsx`, `__tests__/rntl/onboarding/ChatsListScreenSpotlight.test.tsx` |
| P1-ADD-01 | Locked PDF showed a raw native error | P2 | Found while writing Phase 1 attachment failure tests. | `__tests__/integration/phase1/attachmentFailures.test.ts`, `__tests__/unit/services/documentService.test.ts` |
| P1-ADD-02 | Cancelled video export could resolve late | P2 | Found while writing Phase 1 cancellation tests. | `__tests__/integration/phase1/cancellationAndExport.test.ts`, `__tests__/unit/services/videoExport.test.ts` |
| P1-ADD-03 | Incomplete image model lost its missing-file names | P2 | Found while writing Phase 1 model failure tests. | `__tests__/unit/screens/modelReadiness.test.ts`, `__tests__/integration/phase1/modelRecovery.rendered.test.tsx`, `__tests__/unit/services/modelFailureHandler.test.ts` |

## AG-01 — New agent chat cannot scroll

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; source inspection and Jest (no device).
- **Input:** open a new Agent Mode chat on a small phone with 30 writable folders and expanded help; keyboard up.
- **Reproduction steps:** 1. Open Agent chat. 2. Scroll down through introductory cards. 3. Try to reach the composer and final setting.
- **Expected:** header, one flexible message list and a docked composer; all intro details reachable and the composer stays visible.
- **Observed (source inspection and plan report):** `LongRunEntryCard`, `AgentComputerCard`, `WorkPermitBar` and `LongTasksPanel` sat above `ChatMessageArea` in an unbounded column; repeated Android permission text and a Windows elevated-actions line appeared on Android. The device screenshot was not available in this VM, so the device reproduction was not rerun here.
- **Severity:** P1.
- **Cause:** unbounded flex column with extra cards above the virtualized list; platform copy not gated.
- **Fix:** bounded flex column (compact header `flexShrink: 0`, list `flex: 1, minHeight: 0`, docked composer), intro moved into one expandable `AgentChatIntro` with independently scrollable sheets, urgent approvals in `ApprovalAlertBar`, empty-chat intro inside a ScrollView, Windows copy gated to Windows in `approvals.ts`, status shows the model name and "Loads on send".
- **Regression tests:** agent chat intro rendered tests, ChatScreen tests, work permit unit/rendered tests (listed above).

## CHAT-02 — Working area and reply density

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; source inspection and Jest.
- **Input:** a 500-line reply, a one-word reply, rapid pause/resume/stop, engine error.
- **Reproduction steps:** 1. Send a prompt that takes a short reply and a long reply. 2. Watch the area above the composer while waiting and streaming. 3. Open message actions.
- **Expected:** one 40–48dp status line with real stage, Pause/Resume and details on request; sender/time once per group; one overflow menu; short replies hug content; short "Message…" placeholder.
- **Observed (source inspection and plan report):** separate Pause and Working rows, duplicated progress/timestamps, an empty bubble while waiting, and stacked status cards. The device screenshots were not available in this VM.
- **Severity:** P2.
- **Cause:** multiple status owners rendered at once; message metadata per bubble.
- **Fix:** `statusStrip.ts` + `StatusStrip.tsx` as the one live-region strip with real stages, Pause/Resume and details toggle; detailed progress only on request; no empty thinking bubble; `messageGroups.ts` + `ChatMessage` show sender/time once per group with one `•••` menu; tighter padding and gaps; composer grows from one line to a scrollable editor.
- **Regression tests:** status strip unit/rendered, message grouping unit/rendered, ChatMessage, display messages, model runtime status.

## HOME-03 — Oversized starter boxes

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest rendered tests.
- **Input:** open Home at standard text size on the pictured phone; open See all and search.
- **Reproduction steps:** 1. Open Home. 2. Count complete starter rows visible. 3. Tap a starter and its info button. 4. Open See all.
- **Expected:** one divided list of 64–80dp rows (minimum 72dp implemented), 12dp side padding, concise title, one-line preview, readiness icon, trailing action with 48dp targets; blocked states explained inline; extra templates under See all with search, favorites and recents.
- **Observed (source inspection and plan report):** nested cards left only three complete starters visible and repeated readiness/decorative labels.
- **Severity:** P2.
- **Cause:** card stack with repeated labels per starter.
- **Fix:** `GuidedWorkflowsCard` one divided list with `StarterRow`, info sheet, inline "Needs: …" + Set up; `src/design/guidedWorkflows.ts` titles/previews; new `HomeStartersSeeAll` and persisted `homeStarterPrefs`; host updated.
- **Regression tests:** guided workflows card/host rendered tests, home starters unit/integration tests.

## PROMPT-04 — Make Improve prompt discoverable

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest unit/rendered tests.
- **Input:** empty composer, "red fox" in image mode, a 200-character draft, continuing to type while a proposal is shown.
- **Reproduction steps:** 1. Type a short draft, a long draft and an image prompt. 2. Open composer menu and Improve prompt. 3. Apply, edit, undo and cancel a proposal. 4. Type more before applying.
- **Expected:** Improve prompt available for every nonempty draft in menu and editor; inline shortcut after 120 characters or two lines; image modes offered immediately; preview Original/Proposed with Apply, Edit, Undo, Cancel; never overwrite a newer draft; never auto-send; no second automatic image enhancement.
- **Observed (source inspection and plan report):** Improve prompt was tied to `RewriteButton` conditions and the empty screenshot showed no affordance; image enhancement had a separate path.
- **Severity:** P2.
- **Cause:** single conditional rewrite button; separate image-enhancement path.
- **Fix:** `src/prompts/improvePrompt.ts`, `src/prompts/appliedImagePrompts.ts`, `src/components/promptImprove/*`, ChatInput/ComposeScreen wiring, `improvePromptMode` and per-image-model `imagePromptPresets` in `appStore.ts`; modes Auto/Always/Menu only; actions Better prompt, Organize for AI, grammar only and tones; stale-draft guard; missing-model choice Open Models or Keep original; image modes Original, Realistic, Cartoon, Anime, Custom; image generation skips the second enhancement when the prompt is already improved.
- **Regression tests:** prompt improve unit, ImprovePrompt rendered, ChatInput, applied prompt enhancement skip, answer-first/prompt tests.

## MODEL-05 — Browser download escape route

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest unit/rendered tests with fake picker and filesystem.
- **Input:** a failed or gated catalog download, an HTML sign-in page saved as `.gguf`, a missing shard, a removed drive, an existing file with the same name.
- **Reproduction steps:** 1. Open a model's source details or a failed download. 2. Use Open download in browser / Copy public link. 3. Import the downloaded file. 4. Repeat after restart and with a missing shard or removed drive.
- **Expected:** filename, publisher, host, revision, size and public source link shown; browser import matches format, size, checksum and shard set; HTML pages, incomplete sets and missing dependencies rejected with a plain reason; failed import keeps waiting row and existing files.
- **Observed (source inspection and plan report):** no validated browser-import path or source detail panel; catalog/queue/failure views did not offer the browser actions.
- **Severity:** P1.
- **Cause:** browser fallback was not connected to validated import or pending-state persistence.
- **Fix:** `src/models/browserDownload.ts` (link parsing, token-redacted public links, source facts, browser plan), `browserImportValidation.ts`, `pendingBrowserImports.ts`, `useBrowserImport.ts`, `importImageZip.ts`, `ModelSourcePanel`, `PendingBrowserImports`, Models/DownloadManager/MyModels wiring; `modelManager/scan.ts` now copies to a `.importing` temp file and moves it into place only after the copy succeeds, keeping the old file on failure.
- **Regression tests:** model unit suites (browser download, validation, pending store, pipeline), ModelSourcePanel rendered test, scan branch tests.

## NAV-01 — Remove the global New Chat overlay

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest navigation tests.
- **Input:** tap the global plus on Tools; switch tabs; use stale/hidden tab preferences.
- **Reproduction steps:** 1. Start on a tab other than Chats, e.g. Tools. 2. Tap the floating plus. 3. Check the active conversation/agent.
- **Expected:** no global plus outside Chats; starting on any tab uses a valid fallback; startup, deep links, rail layout and safe areas unchanged.
- **Observed (source):** `GlobalNewChatFab` showed whenever `!desktop && activeTab !== 'ChatsTab'`, and its press started a chat from Tools.
- **Severity:** P2.
- **Cause:** shared overlay mounted in `AppNavigator` and initial-tab logic tied to it.
- **Fix:** pure `initialMainTab` in `src/navigation/initialTab.ts`; deleted `GlobalNewChatFab.tsx`; removed overlay/import/focus tracking from `AppNavigator.tsx`; kept the local Chats handler.
- **Regression tests:** initial-tab unit test, AppNavigator suite, ChatsListScreen suites.

## NAV-02 — Chats list duplicate and missing actions

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest rendered tests.
- **Input:** empty ordinary list, populated list, selection mode, empty search, empty archive, desktop width.
- **Reproduction steps:** 1. Open Chats with no chats. 2. Count New chat controls. 3. Search for a missing word; open empty Archive. 4. Long-press to select. 5. Open on Windows desktop shell.
- **Expected:** one inline New chat on an empty list, one floating action on a populated mobile list, none during selection or on desktop; Clear search on empty search results; Return to chats on empty archive; onboarding steps 2 and 14 target whichever action exists.
- **Observed (source):** empty state had its own New Chat while the floating action rendered whenever selection was inactive; empty search/archive had no direct action.
- **Severity:** P2.
- **Cause:** two independent render conditions for creation controls; no empty-state actions.
- **Fix:** `ChatsListScreen`, new `ChatsEmptyState`, styles; hidden during selection and with the desktop shell; `ChatsListScreenSpotlight` tests updated for whichever action exists.
- **Regression tests:** ChatsListScreen rendered suite, ChatsListScreenSpotlight suite, AppNavigator suite.

## P1-ADD-01 — Locked PDF showed a raw native error

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest with boundary mocks of the PDF extractor.
- **Input:** attach `locked.pdf` whose extractor rejects with a password/encrypted message.
- **Reproduction steps:** 1. Attach a password-protected PDF in a chat. 2. Read the error.
- **Expected:** plain recovery message: remove the password or export an unlocked copy, then attach again.
- **Observed (test boundary):** the extractor message passed through unchanged, with no recovery step.
- **Severity:** P2.
- **Cause:** `documentService.readContent` rethrew PDF extraction errors without classifying locked/encrypted errors.
- **Fix:** catch in `readContent` maps `/password|encrypted|locked|decrypt/i` for PDFs to `This PDF is locked. Remove its password or export an unlocked copy, then attach it again.`; other errors still pass through.
- **Regression tests:** `__tests__/integration/phase1/attachmentFailures.test.ts`, `__tests__/unit/services/documentService.test.ts`.

## P1-ADD-02 — Cancelled video export could resolve late

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest with mocked native video/TTS modules.
- **Input:** press cancel while native encoding is pending, then let the native encode promise resolve successfully.
- **Reproduction steps:** 1. Start Save as video. 2. Press cancel during encoding. 3. Native callback arrives late with a saved file.
- **Expected:** the export rejects as cancelled and reports no saved video.
- **Observed (test):** `exportSlidesVideo` returned the late native success result even though `cancelVideoExport()` had run.
- **Severity:** P2.
- **Cause:** `cancelled` was checked in the catch path and before encode, but not after `await Native.exportSlides(...)` resolved.
- **Fix:** `src/services/videoExport.ts` checks `cancelled` after the encode await and throws `VideoExportCancelled`.
- **Regression tests:** `__tests__/integration/phase1/cancellationAndExport.test.ts`, `__tests__/unit/services/videoExport.test.ts`.

## P1-ADD-03 — Incomplete image model lost its missing-file names

- **Build / environment:** base `c0fca44ea` + Phase 1 working tree; Jest unit/rendered tests.
- **Input:** `ImageModelIncompleteError(['vae_decoder.mnn', 'clip_v2.mnn.weight'])`.
- **Reproduction steps:** 1. Try to load an image model with missing encoder/decoder files. 2. Read the failure card.
- **Expected:** the card names the missing files and tells the person to download the model again, with no "Load Anyway".
- **Observed (test):** `reasonFromLoadError` matched the word "missing" in the typed error and returned `not-downloaded`; the card said only "That model isn't on your device yet. Download it from the Models screen."
- **Severity:** P2.
- **Cause:** message-regex classification ran before the typed error discriminant.
- **Fix:** `reasonFromLoadError` checks `isImageModelIncompleteError` first and returns a new `incomplete-model` reason; `modelNotReadyAlert` shows the typed message (missing files + "Delete and re-download this model.").
- **Regression tests:** `__tests__/unit/screens/modelReadiness.test.ts`, `__tests__/integration/phase1/modelRecovery.rendered.test.tsx`, existing `__tests__/unit/services/modelFailureHandler.test.ts`.

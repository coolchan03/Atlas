# Atlantis 0.613 design and flow audit (against Owl-Listener/designer-skills)

Audited baseline: `0c890f979` (version 0.612) plus the 0.613 fixes in this branch. A follow-up pass finished DS-10 (App startup test) and DS-12 (top bar title long press for screen readers). A third pass migrated the Home styles and floating add button to spacing tokens, added a spacing guard and ratchet, and replaced stale release evidence with 0.613-bound evidence.
Reference collection: https://github.com/Owl-Listener/designer-skills (skills used as the rule set: `accessibility-audit`, `loading-states`, `error-handling-ux`, `feedback-patterns`, `responsive-design`, `layout-grid`, `design-token`).
Project rules: `DESIGN.md`, `docs/design/ATLANTIS_DESIGN_SYSTEM.md`, `docs/design/VISUAL_HIERARCHY_STANDARD.md`.

## Scope and grounding

What was checked directly:
- Whole-repo static scans: raw colour literals (kept out by `__tests__/unit/design/noRawColours.test.ts`), hardcoded font sizes (only `src/constants/index.ts` tokens), font weights above 400 (0 matches), icon-only buttons (`scripts/a11y-icon-buttons.cjs` reports 0 unlabelled), emoji scan.
- Shared UI primitives: Button, EmptyState, ErrorState, ScreenHeader, TileGrid, AppSheet, Select, CustomAlert, UndoBar, ThinkingIndicator, AnimatedPressable, PulsatingIcon, OfflineBanner, AppTopHeader, ShellTopBar, FloatingAddButton, ErrorBoundary.
- Core flows traced by reading code: app start (`App.tsx`), startup/lock/retry, navigation shell (`AppNavigator.tsx`, `WideNavLayout.tsx`), Home, Settings search, Tools library search/filters, Chats list header/search, command palette, undo bar, bottom sheets, alerts, selects.
- Automated checks run locally: `npx tsc --noEmit` (pass), eslint on changed files (pass), Jest suites: design/a11y/theme (83 tests), shared controls + AppSheet/CustomAlert/ErrorState/AppSheet (224 tests), Home/Settings/ChatsList/CommandPalette/skills/tools library/search (183 tests), version consistency/latest notes (pass). Follow-up pass: `App.test.tsx` (3 tests, now collected), shell top bar (7 tests), ChatsTopBar (5 tests) and ChatsListScreen suite. Third pass: spacing and release-evidence guards plus Home, QuickHome, f28 visual guards and release gate suites (194 tests). The full suite was not run.

What was NOT verified:
- Per-screen visual review at phone, tablet, foldable and Windows sizes; no browser or device was run and no screenshot was reviewed.
- Most of the 172 screen files were not opened. Their rows are `UNVERIFIED`.
- The 650 skill definitions and their runtime tool contracts were not traced one by one; only the skill gating/contract modules and their unit suites were checked.
- `__tests__/App.test.tsx` now runs (DS-10 fixed) and covers download restore, the boot error retry screen and the run-once startup guard. Other screens still rely on their own existing suites.
- Raw spacing values remain in 308 legacy files (1,914 matches). The new guard stops growth, but the legacy files need a screen-by-screen visual pass before they are migrated.
- No 0.613 device or browser run is recorded. The evidence files now say this truthfully and the stable release gate stays closed until real results are recorded.
- Live GitHub Pages deployment, Windows/Android binaries and publish gates were not run from this workspace.

## Executive summary

Overall readiness: **0.613 is ready for review and versioned for release. Preview and developer builds can run. Stable publishing is blocked until a real 0.613 device or browser run is recorded.** No P0 blocker was found in the inspected core paths. All P1 findings are fixed, and all P2/P3 findings are fixed or contained by a guard. The remaining risk sits in breadth, not in the paths touched.

Top 3 systemic risks:
1. **Unverified breadth.** 172 screen files and the skill catalogue exist; only the core paths and shared controls were traced. Large feature areas (Chat send/save, Agents, Projects, Artifacts, Business, Study, Emergency, device tools) remain `UNVERIFIED` without a device/browser pass.
2. **Device evidence gap.** `__tests__/App.test.tsx` now runs and passes (DS-10 fixed), and the release evidence is bound to 0.613 with old 0.0.604 records kept only as history (DS-14). The stable gate stays closed until a real 0.613 device/browser run is recorded. The full test suite was not run for this audit.
3. **Legacy token drift.** Home and the floating add button now use `SPACING` tokens and a guard blocks new raw spacing (DS-11). The remaining 1,914 raw spacing values in 308 legacy files still need a screen-by-screen visual pass before they can move to tokens safely.

## Findings

| ID | Severity | Area | File / Symbol | Evidence | Impact | Concrete fix |
|---|---|---|---|---|---|---|
| DS-01 | P1 High | Screens & accessibility | `src/components/onboarding/PulsatingIcon.tsx` | `TouchableOpacity` around the Home setup dot had no `accessibilityRole` or `accessibilityLabel`; 20 dp box + 12 dp hit slop = 44 dp, below the 48 dp token. | Screen readers announce an unnamed button; miss-prone tap target on the first-run path. | Add `accessibilityRole="button"`, label "Open Atlantis setup tips", hint, and 14 dp hit slop (48 dp target). Done in 0.613; test added. |
| DS-02 | P1 High | Interaction / feedback | `src/components/AppSheet.tsx` (`createSheetPanResponder`) | Swipe-to-dismiss closed the modal and called `onClose` but never `onClosed`; its 150 ms timing and spring ignored reduced motion. | Callers that chain another sheet from `onClosed` (iOS modal presentation) can break; motion-sensitive people still get animation. | Call `onClosedRef.current?.()` on swipe release; pass a motion-aware duration ref (0 when reduced); add `accessibilityViewIsModal`. Done in 0.613. |
| DS-03 | P1 High | Startup / error handling | `App.tsx` (`initializeApp`, `StartupScreen`) | The catch only logged and set `isInitializing=false`, opening the app with partially initialised state and no message or retry. | A failed hardware/model init looks like an empty or broken app; user has no next step. | Add a startup error screen with plain-language guidance and a "Try again" retry; render it instead of the app. Done in 0.613; startup retry and run-once guard tested in `__tests__/App.test.tsx`. |
| DS-04 | P1 High | Startup / races | `App.tsx` (`initializeApp` deps, startup effect) | `initializeApp` depends on `authEnabled`; the mount effect re-runs whenever the app-lock setting toggles. | Turning the app lock on/off re-runs hardware detection, download recovery and schedules another 8 s update timer. | Guard startup with a `startupStarted` ref so it runs once per launch; retry calls the callback directly. Done in 0.613. |
| DS-05 | P1 High | Feedback / accessibility | `src/components/CustomAlert.tsx` | Alert action buttons lacked `accessibilityRole`/label and had no minimum touch height (~39–43 dp); `loading` showed a spinner but left buttons active. | Buttons are announced without a role and can be double-tapped while a save is in flight; small target. | Add button role/label/state, `minHeight: SIZES.touchTarget`, disable buttons while `loading`, dim them. Done in 0.613; tested. |
| DS-06 | P1 High | Forms / accessibility | `src/components/Select.tsx` | `Done` had no role/label or min target; field/options had no minimum target; modal fade ignored reduced motion; backdrop was an unlabelled pressable; empty options had no message. | Screen-reader users hear unnamed controls and motion is not reduced; empty lists look broken. | Label the field's expanded state, mark the sheet modal, label each option with its hint, give Done a role/label and 48 dp target, honour reduced motion, show "No choices yet.", hide the backdrop from screen readers. Done in 0.613; tested. |
| DS-07 | P2 Medium | Feedback / accessibility | `src/chats/UndoBar.tsx`, `UndoBar.styles.ts` | Five UNDO touchables had labels but no `accessibilityRole`; the touch area was label text plus 4 dp padding (~19–27 dp high). | Time-limited undo is hard to hit and announced as plain text. | Add `accessibilityRole="button"` and 48 dp minimum height/64 dp width. Done in 0.613. |
| DS-08 | P2 Medium | Empty/error states | `src/components/EmptyState.tsx`, `src/components/ErrorState.tsx` | Action/retry buttons used `minHeight: 44` instead of `SIZES.touchTarget` (48) and did not expose disabled state to screen readers. | Inconsistent touch size and disabled buttons are not announced. | Use `SIZES.touchTarget`, label the buttons, add `accessibilityState.disabled` and dim while disabled. Done in 0.613; tested. |
| DS-09 | P2 Medium | Motion / navigation | `src/navigation/AppNavigator.tsx` (`TabBarIcon`) | Focus scale always ran `withSpring`; `useMotionReduced` was not consulted. | Motion-sensitive people still get a spring on every tab change despite reduced motion. | Set the scale directly when motion is reduced; keep the spring otherwise. Done in 0.613. |
| DS-10 | P2 Medium | Tests / dead code | `jest.config.js`, `__tests__/App.test.tsx` | `testPathIgnorePatterns` excluded `App.test.tsx`, and the test failed when forced: mocked stores lacked `subscribe` (used by share/link intake effects), so the ErrorBoundary caught the crash before startup ran. | Startup and auth regressions had no automated coverage; the ignored test gave false confidence. | Rebuild the test mocks (subscriptions, startup side effects), use RTL with `waitFor`, add tests for the boot error retry screen and the run-once guard, and remove `App.test.tsx` from the ignore list. Done in 0.613 follow-up; 3 tests pass. |
| DS-11 | P2 Medium | Tokens / design system | `src/screens/HomeScreen/styles.ts`, `widgetStyles.ts`, `HomeStartersSeeAll.tsx`, `HomeShortcutsCard.tsx`, `QuickHome.tsx`, `src/components/FloatingAddButton.tsx`, older screen styles | Raw spacing numbers outside the `SPACING` scale in many legacy style files. The Home styles (91 matches) and the floating add button offsets were migrated; `SPACING.xxs` (2) was added for tight inline gaps. A scan still finds 1,914 raw spacing values in 308 legacy files. | Visual drift between screens and themes; density/layout scaling cannot work consistently. | Home and the floating add button now use `SPACING` only (no visual size change except 1 px on two tiny values). `__tests__/unit/design/spacingTokens.test.ts` locks the migrated files at zero and ratchets the legacy count at 1,914. Remaining legacy files need a visual screen-by-screen pass and the baseline must go down as they migrate. Guard done; legacy migration remains. |
| DS-12 | P2 Medium | Accessibility | `src/shell/ShellTopBar.tsx`, `src/components/AppTopHeader.tsx`, `src/screens/ChatsTopBar.tsx` | The page title used plain `Text onLongPress` without an accessibility action or role. The wide Chats title had a hint but no role or action. | Screen-reader users cannot discover or run the locked-chats long press on the title. | Make the title a button with a long-press accessibility action and hint when `onTitleLongPress` is present (both top bar branches, forwarded through `AppTopHeader`), and do the same for the wide Chats title. Done in 0.613 follow-up; tests added. |
| DS-13 | P3 Low | QoL / forms | `src/screens/SettingsScreen.tsx`, `src/toolsLibrary/ToolsLibraryScreen.tsx` | Search inputs had no clear button; Settings lacked `returnKeyType="search"` and `autoCorrect={false}`. | Extra editing to start a new search; keyboard does not show Search. | Add a labelled 48 dp Clear button when the query is non-empty and search keyboard options. Done in 0.613. |
| DS-14 | P3 Low | Release process | `docs/release-evidence/{web,android,windows}.json` | Evidence changed to version 0.613 and the 0.613 release notes. The 0.0.604 runs moved to `historicalTestedDevices`; `testedDevices` is empty and `checks.deviceTests` is `not-run`. | Stale evidence can no longer pass as 0.613 evidence, and the stable gate now blocks until real 0.613 device or browser runs are recorded. | `__tests__/unit/release/releaseEvidence.test.ts` binds each evidence file to the package version and checks that the stable gate stays closed while preview still opens. Remaining: record real 0.613 runs for each platform before a stable publish. Real device runs are not possible in this workspace. |

No `P0 Blocker` was confirmed in the inspected scope.

## Flow and coverage matrix

Statuses: `OK` = code traced and relevant automated check passed; `DEFECT` = a defect is open; `UNWIRED` = no path found; `UNVERIFIED` = not traced in this pass.

### Core screens and user actions

| Item | Action | Status | Evidence / note |
|---|---|---|---|
| App startup | Launch -> splash -> retry/main | OK | DS-03/DS-04 fixed; `__tests__/App.test.tsx` passes download restore, boot retry, and run-once guard tests. |
| App lock | Enable/disable lock, unlock | OK (static) | Lock branch and auth store traced; startup no longer re-runs on toggle. |
| Onboarding | Complete or reset onboarding | UNVERIFIED | Not traced in this pass. |
| Home | Open setup tips | OK | DS-01 fixed and covered by new rendered test. |
| Home | Search, customize, model picker, sections | OK | Static trace + `HomeScreen.test.tsx` pass. |
| Chats list | Search, filters, empty/archive states | OK | Static trace + `ChatsListScreen.test.tsx` pass. |
| Chat | Compose, send, stream, stop, retry, save | UNVERIFIED | Hooks read; full end-to-end path not traced this pass. |
| Settings | Search, clear, categories, advanced toggle | OK | Static trace + `SettingsScreen.test.tsx` pass; clear button added (DS-13). |
| Tools library | Search, filter, clear, open, favorite/hide | OK | Static trace + tools library unit suites pass; screen-level flow not rendered in this pass. |
| Command palette | Open, type, arrow keys, pick scope | OK | Static trace + `CommandPalette.test.tsx` pass. |
| Skills | Browse, toggle, setup gate, import, run | UNVERIFIED | `SkillsScreen`/contract read partially; `unit/skills` suites pass; no end-to-end run. |
| Bottom sheets | Open, Done/backdrop/swipe close, onClosed | OK | DS-02 fixed; `AppSheet.test.tsx` pass. |
| Alerts | Confirm, cancel, loading state | OK | DS-05 fixed; `CustomAlert.test.tsx` + new rendered test pass. |
| Dropdowns | Open, choose one/many, Done, empty | OK | DS-06 fixed; new rendered test passes. |
| Undo bar | Undo chat/project/merge/bulk/edit | OK (static) | DS-07 fixed; button roles and 48 dp targets added. |
| Empty/error states | Action/retry, disabled | OK | DS-08 fixed; ErrorState + new tests pass. |
| Reduced motion | Tab switch, sheet close, thinking dots, press scale | OK (static) | DS-02/DS-09 fixed; other animations also use `useMotionReduced` (AnimatedPressable, AnimatedEntry, ThinkingIndicator, PulsatingIcon). |
| App update check | Daily check after 8 s | UNVERIFIED | Not traced beyond startup code. |
| Release / publish | Web, Windows, Android artefacts | UNVERIFIED | Version bumped to 0.613. Evidence is 0.613-bound and truthfully marks device tests not run, so the stable gate blocks until real runs exist. Workflows were not dispatched from this workspace. |

### Shared controls
`Button`, `Card`, `ScreenHeader`, `TileGrid`, `OfflineBanner`, `AppTopHeader`, `ShellTopBar`, `FloatingAddButton`, `ErrorBoundary`: read and scanned; no P0/P1 found. DS-12 is fixed: the actionable title is a button with a named long-press action on both top bar branches and in the wide Chats header. `Button`, `ScreenHeader`, `TileGrid` use tokens; `FloatingAddButton` offsets now use `SPACING` and are locked by the spacing guard.

### Skill and feature entrypoints
| Item | Status | Note |
|---|---|---|
| `src/skills/SkillsScreen.tsx` and skill contract/gate modules | UNVERIFIED | Unit suites in `__tests__/unit/skills` and integration `skills` pass; not every skill contract traced. |
| 650 built-in skill definitions | UNVERIFIED | Data catalogue not individually audited. |
| Tools library `useToolsLibrary` / `filterCatalog` / hidden tools | OK | Unit suites pass; empty-result message exists (`tools-no-match`). |
| Settings search index | OK | Tests pass; no-match message exists (`settings-no-match`). |
| Command palette results | OK | Test pass; "No match" empty state exists. |
| Offline banner | UNVERIFIED | Mounted only in ChatScreen (`src/screens/ChatScreen/index.tsx`); intent for other screens not confirmed. |

### Full screen inventory

Every file under `src/screens` is listed. Status is `UNVERIFIED` unless a flow above was traced.

| Screen file | Status | Note |
|---|---|---|
| `src/screens/AboutScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AboutYouScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AgentActivityScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AgentEditScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AgentsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AnalysisToolsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AppearanceScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ApplySitesSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ApprovalsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ArtifactsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AssistantAccessScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AtlasHubScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/AutofillScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/BackgroundSettingsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/BackupScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/BriefStorySheet.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/BriefingPaperScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/BrowserScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/CallSetupScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatRoute.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/AgentChatIntro.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/ApprovalAlertBar.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/BranchComparisonSheet.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/ChatMessageArea.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/ChatModalSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/ChatScreenComponents.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/ChatSearchBar.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/ChatWidgets.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/MessageRenderer.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/StatusStrip.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/StoppedReplyBar.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/WorkDetailsGroup.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatScreen/index.tsx` | UNVERIFIED | Only hooks and entry components were read; full send-to-save flow and error paths were not traced in this pass. |
| `src/screens/ChatsEmptyState.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatsListScreen.tsx` | OK | Static trace + ChatsListScreen RTL tests pass (empty, search, filter, folder flows). |
| `src/screens/ChatsSplitPane.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ChatsTopBar.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/CodeSandboxScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/CompassScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ComposeScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/DailyBriefScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/DeviceInfoScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/DocumentPreviewScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/DownloadManagerScreen/index.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/DownloadManagerScreen/items.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/DrugReferenceScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/EmergencyScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/EpisodeAudioButtons.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ExamHistoryParts.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/FieldCalcScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/FieldGuidesScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/FolderContents.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/GalleryScreen/FullscreenViewer.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/GalleryScreen/GalleryTools.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/GalleryScreen/GridItem.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/GalleryScreen/index.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/GitHubScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HelpScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeGuidedWorkflows.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeLaunchpadSections.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeSections.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeShortcutsCard.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeStartersSeeAll.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeStudyCard.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/HomeToolTiles.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/LearningReliabilityWidget.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/LiveWidgets.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/MusicPlayerWidget.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/QuickHome.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/ReadAloudWidget.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/HomeScreen/index.tsx` | OK | Static trace + HomeScreen RTL tests pass. Setup hint is now a labelled button (DS-01). |
| `src/screens/ImageModelTestScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/KnowledgeBaseScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/LearningDigestCard.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/LearningListScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/LearningReliabilityScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/LearningScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/LockScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/MapsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/McpServersScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/MetalDetectorScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelDownloadHelpers.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelDownloadScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/GenerationProfilesSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/ImageGenerationSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/ModelRoutingSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/SystemPromptSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/TextGenerationAdvanced.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/TextGenerationSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelSettingsScreen/index.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelTestScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/FileSourcePanels.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/ImageFilterBar.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/ImageModelsTab.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/RoleBenchmarkCard.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/TextFiltersSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/TextModelsTab.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/TranscriptionModelsTab.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ModelsScreen/index.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/MusicStudioScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/MyModelsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/NoiseMeterScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/OfflineLibraryScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/OnboardingScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/OrphanedFilesSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PassphraseSetupScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PedometerScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PhrasesScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PlannerScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PracticeParts.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PracticeScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/PresentationScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectActionsSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectChatsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectDetailKnowledgeBaseSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectDetailScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectDocumentScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectEditScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectPinnedSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectSetupRetryNotice.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectSnapshotsSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ProjectsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/QualityChecklistScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ReadAloudExtras.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ReadAloudScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/RemoteServersScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/RubricScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ScoreEditorScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/SecuritySettingsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/SelfCheckScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/SettingsScreen.tsx` | OK | Static trace + SettingsScreen RTL tests pass. Clear-search button added (DS-13). |
| `src/screens/StatisticsPanel.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/StatisticsResults.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/StatisticsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/StorageSettingsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/StudyScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/SurvivalManualScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/SyncConflictScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/TeamChatScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/TeamDetailScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/TeamMemberPicker.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/TeamRunPanel.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/TeamRunningBar.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/TeamsScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ToolAuditScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/ToolsScreen/index.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/VoiceLabScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/WorkspaceScreen.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/codeSandbox/SandboxPanels.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/compass/CompassDial.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/compass/LevelView.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/compass/PressureCard.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/compass/Readout.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/compass/SensorCards.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/AdvisoryImport.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/ExamSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/ExportSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/FindingEvidencePanel.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/HistoricalReportsPanel.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/KnowledgeGraphSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/MistakeReviewSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/ProgressSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/ProjectZip.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/QuestionImport.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/learningReliability/ReportOutcome.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/storage/CacheCleanupSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/storage/FreeUpSpaceSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/storage/RecentlyDeletedSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/storage/StorageItemsSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/storage/SyncConflictsEntry.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/storage/SyncConflictsSection.tsx` | UNVERIFIED | Not opened or traced in this pass. |
| `src/screens/syncConflict/ConflictDiffView.tsx` | UNVERIFIED | Not opened or traced in this pass. |

## Prioritized remediation plan

### Quick wins (done in 0.613)
1. DS-01 PulsatingIcon label, hint and 48 dp hit area.
2. DS-05 CustomAlert button roles, 48 dp height, double-tap guard while loading.
3. DS-06 Select labels, modal semantics, 48 dp targets, reduced motion, empty message.
4. DS-07 UndoBar button roles and 48 dp targets.
5. DS-08 EmptyState/ErrorState 48 dp buttons and disabled state.
6. DS-02 AppSheet swipe onClosed and reduced motion.
7. DS-09 Tab bar reduced motion.
8. DS-03/DS-04 startup error retry screen and run-once guard.
9. DS-13 clear buttons and search keyboard options.
10. Rendered tests for the shared-control changes; version bump to 0.613 and release notes.
11. DS-10 `App.test.tsx` now runs with tests for download restore, the boot retry screen and the startup run-once guard.
12. DS-12 top bar title long press is a screen-reader button with a named action, with tests for phone and wide headers.
13. DS-11 Home screen styles and the floating add button now use `SPACING`; a guard test locks those files at zero raw spacing and ratchets the legacy count.
14. DS-14 release evidence is bound to 0.613, old 0.0.604 device records are history only, and the stable gate is locked until real 0.613 runs are recorded.

### Next pass (before a stable claim)
1. Run a device/browser smoke pass on 0.613 (phone, tablet, Windows, web). Replace the empty `testedDevices` in each evidence file with those real results and update `rollback` with the previous published build links (DS-14). Stable stays blocked until this is done.
2. Spot-check the largest feature areas: Chat send/save/retry, Agents, Projects, Artifacts, Business, Study, Emergency, device tools. Mark only what was actually traced.
3. Burn down the 1,914 raw spacing values screen by screen with a before/after screenshot check, lowering the baseline in `__tests__/unit/design/spacingTokens.test.ts` as each file migrates (DS-11).
4. Run the full test suite before the release dispatch (`npm test`, plus lint/typecheck) and record the results.

### Structural refactors
1. DS-11: continue the legacy screen style migration to `SPACING`/`SIZES`/`radius()` (Home done; 1,914 raw values remain under the ratchet) and keep the guard test green.
2. Make one shared accessible pressable/touch-target wrapper and route repeated touchable-without-role patterns through it; extend the a11y scanner beyond icon-only buttons.
3. Add a motion audit test that fails when new `withSpring`/`Animated.timing` calls bypass `useMotionReduced`.
4. Replace stale release evidence files with a generated evidence step from real CI/device runs.
5. Add a per-area screen contract checklist (loading, empty, error, disabled) so the `UNVERIFIED` backlog can be worked down systematically.

## Release status for 0.613

- Version 0.613 is set in `package.json`, `package-lock.json`, `web/`, `desktop/`, `android/app/build.gradle`, iOS `MARKETING_VERSION`, and release notes in `docs/ATLAS_RELEASE_0.0.105.md`; `node scripts/release/check-version-consistency.cjs` passes.
- Release evidence in `docs/release-evidence/{android,windows,web}.json` is bound to 0.613. Device tests are marked `not-run` and the old 0.0.604 records are history only, so the stable release gate stays closed until real 0.613 device/browser runs are recorded. Preview and developer builds can still be produced.
- Web deploys on merge to `main` (workflow `atlas-web.yml`). Windows and Android releases need `workflow_dispatch` with `publish=true` (`atlas-windows.yml`, `atlas-apk.yml`); this workspace has no GitHub token to dispatch them. The stable channels will reject the run while device tests are `not-run`.

# Atlantis 0.613 design and flow audit (against Owl-Listener/designer-skills)

Audited baseline: `0c890f979` (version 0.612) plus the 0.613 fixes in the branch `feat/designer-skills-audit-0.613`. Updated on 2027-01-01 after the full screen pass, the 5 quality-of-life features and the follow-up deep audit.

Pass history:
1. Shared controls, startup, top bars, release evidence and spacing tokens (DS-01 to DS-14).
2. Skill screen, contracts, gates, packs and six initial screen groups (commit `a547f7a3c`).
3. Remaining visible screens, 5 quality-of-life features, shared-component deep pass, screen-logic audit, pack data audit and route coverage (this pass).
Reference collection: https://github.com/Owl-Listener/designer-skills (skills used as the rule set: `accessibility-audit`, `loading-states`, `error-handling-ux`, `feedback-patterns`, `responsive-design`, `layout-grid`, `design-token`).
Project rules: `DESIGN.md`, `docs/design/ATLANTIS_DESIGN_SYSTEM.md`, `docs/design/VISUAL_HIERARCHY_STANDARD.md`.

## Scope and grounding

What was checked directly:
- Whole-repo static scans: raw colour literals (`__tests__/unit/design/noRawColours.test.ts`), hardcoded font sizes and weights, emoji scan, icon-only button scan, and the spacing guard in `__tests__/unit/design/spacingTokens.test.ts`.
- Screen passes: every visible screen group was read and fixed where a real defect was found. This pass covered Chat, Chats list, Agents, Artifacts, Atlas Hub, Field Calc, Field Guides, Model Settings, Models, the rest of Home, core hubs (Agents, Artifacts, Atlas Hub, Autofill, Analysis Tools, Code Sandbox, Presentation, Projects, Self Check, Tool Audit, Workspace), field/data screens (Compass, Exam History, Statistics, Sync Conflict, Team controls, Learning reliability panels), Desktop sidebar and shared components.
- Shared UI primitives: AnimatedPressable, NumericStepper, SwipeRow, FindOnPageBar, NumberField, ChatPinGate, ProjectPinGate, ChatInput, ChatMessage, GenerationSettingsModal, ModelSelectorModal, Tablets, SideRail, Nearby Sync, Emergency tools, Learning game, Add-ons, Agent Workbench and Chat Options; plus the earlier Button, EmptyState, ErrorState, ScreenHeader, TileGrid, AppSheet, Select, CustomAlert, UndoBar, ThinkingIndicator and ErrorBoundary.
- Screen logic and state: `chatListGrouping.ts`, `DownloadManagerScreen/retryHandlers.ts`, `storage/syncConflictCount.ts`, `learningReliability/ProjectZip.tsx`, `networkStatus.ts`, `offlineSendQueue.ts`, `chatStore.ts`, `projectStore.ts`, `projectSave.ts`, `myModelsDeletion.ts` and `useAppState.ts`.
- Skill definitions and contracts: 60 curated built-in skills and all 15 bundled packs (590 pack skills). Pack data integrity tests check names, duplicates, descriptions, bodies, resources and resolved license/source metadata. Runtime contract, health, setup, capability and gate modules agree on MCP servers, platform, approval and secrets.
- Route coverage: `routeMatrix`, `screenNavigationAudit`, `registeredScreenNames` and `screenRegistry` suites pass (167 routes). No clearly unreachable or unregistered visible screen was found.

### Quality-of-life features added in this pass

| Feature | Result | Main files |
|---|---|---|
| Skills search and filters | Labelled search box with clear button, search keyboard options, and All / Installed / Ready / Needs setup / Off filter chips. Search covers installed, built-in and bundled pack skills. The no-match empty state waits for bundled pack search and only shows when no pack skill matches. Empty-result reset action added. | `src/skills/SkillsScreen.tsx`, `SkillsFilterBar.tsx`, `skillScreenFilter.ts`, `SkillsPacksSection.tsx` |
| Global offline status and queued note | One app-shell strip shows the offline banner on all main screens (not on lock or startup). A queued-message note says saved offline / saved to send later and explains the queue sends when a model is chosen. While the strip is visible, screens inside navigation get top inset 0 so the status bar area is not padded twice. | `App.tsx`, `src/components/OfflineQueueNotice.tsx`, `OfflineBanner.tsx` |
| Chat More menu | Every chat row, including project chat lists, has an accessible 48 dp More button. Long-press/More opens the shared options sheet; right-click (Windows/web) opens Rename, Pin/Unpin, Export as Markdown, Move to project and Delete. Move to project picker hides locked projects and private chats; Home recents and the Windows desktop sidebar use the same menu. The closed Move dialog is safe with no project list. | `ChatsListScreen.tsx`, `ChatOptions.tsx`, `ChatMoveProjectModal.tsx`, `ProjectDetailScreen.tsx`, `ProjectChatsScreen.tsx`, `DesktopSidebar.tsx`, `RecentConversations.tsx` |
| Appearance live preview | The existing preview now reflects font, text size, density, numeric corner radius and pill shapes, chat layout (clean, bubbles, message looks), colours, effects and decorations. It sits near the top under “Live preview”. | `src/components/ThemePreview.tsx`, `AppearanceScreen.tsx` |
| Skills Needs setup shortcut | “Needs setup” group and filter list blocked installed and offered built-in skills with the missing requirement, status label, details, key link, readiness check and add/remove controls. Uninstalled pack skills are not repeated there; they show their needs inside the Bundled packs section and are searchable. | `src/skills/SkillsSetupSection.tsx`, `skillScreenFilter.ts`, `SkillsScreen.tsx` |

### Screen and shared-component fixes in this pass

- **Chat**: fixed team chats opening the solo chat when no `conversationId` was given; added an Open Models action when no model is downloaded; exposed image progress with a safe progressbar value; improved image viewer/search/approval accessibility; moved the image viewer out of the 500-line file; removed the local offline banner now that the shell owns it.
- **Chats list and project chats**: split More out of the row press target, kept 48 dp targets, added row hints/states, a clear-search button with search keyboard options, folder expanded state, date headers, a shared right-click menu, Move to project/Remove from project, and a vault PIN modal with busy/double-submit guards. Project chat lists now also have the sibling More button and right-click wrapper.
- **Core hubs**: Workspace no longer updates state during render; Self Check has a double-run guard and retryable error alert; Analysis Tools search filters recent methods; Autofill adds heading role, keyboard types and a 200-character limit; Code Sandbox adds run/save/delete guards and visible errors; Presentation adds selected layout state and accessible export progress; Agents search gets clear button and empty notice; Atlas Workspace adds busy state and double-submit guard.
- **Field and data screens**: Exam History guards damaged dates and adds unique action labels; Compass Dial has an accessible label with heading and bearing; Statistics headings and live announcements; Sync Conflict shows alerts and safe dates with unique keys; finding evidence, knowledge graph and report outcome add busy/live/safe-date behaviour; Team member custom role names are trimmed.
- **Model Settings and Models**: profile edit state resets when a profile is deleted; keyboard Done saves; routing shows selected and stale-model state; context/max-token/temperature values clamp to valid ranges; `formatContext(1536)` now shows `1.5K`; Role Benchmark rolls back a bogus 0% score from a failed call and shows the error; transcription and file-source panels have header/error accessibility and rendered tests.
- **Rest of Home**: Quick Home edit controls are siblings, not nested pressables; Home Study, Shortcuts, Tool Tiles, Loading Overlay, Recent Conversations and Resume Card add busy guards, error alerts, modal/live-region semantics and accessible More buttons.
- **Shared component deep pass**: added roles, labels, disabled/busy/selected/expanded states and larger targets to AnimatedPressable, NumericStepper, SwipeRow, FindOnPageBar, NumberField, ChatPinGate, ProjectPinGate, ChatInput/ChatMessage, GenerationSettingsModal, ModelSelectorModal, TabletDocumentPane, SideRail, NearbySyncSettings, AtlasEmergencyTools, ProjectLearningGame, AddonsSection and AgentWorkbench. `useAppState` now keeps one OS listener and calls the latest handlers.
- **Logic and services**: a failed conflict read clears the count and stays unloaded; project folders order by the newest chat and ignore malformed dates; image retry throws a clear error when the record/metadata/ZIP data is missing; ZIP project guard stops double presses; IPv6 `::` is treated as offline like `0.0.0.0`.
- **Skills and contracts (previous pass, still current)**: skills search/setup additions keep the existing health and gate rules. The consulting-deck pack is included in `PACK_SKILLS` (590 pack skills, 15 packs). `reviewSkill` checks still apply to imported and saved skills; curated built-in prose was not rewritten.

### Automated checks run locally

- `npx tsc --noEmit`: pass.
- ESLint on all 174 changed TS/TSX files: 0 errors, 0 warnings.
- Full Jest suite after this pass: 2,606 suites passed, 17,764 tests passed, 1 skipped, 0 failed. After the final lint refactor of ChatOptions and ProjectDetail, tsc and the focused ChatOptions/offline/ProjectDetail/ProjectChats suites passed again.
- Release evidence guard tests confirm the 0.613 evidence files still mark `deviceTests: not-run` and an empty `testedDevices`, and a stable build stays blocked without real device runs.

What was NOT verified:
- Per-screen visual review at phone, tablet, foldable and Windows sizes; no browser or device was run and no screenshot was reviewed.
- Real Android and Windows native checks and live GitHub Pages/Windows/Android binaries were not run from this workspace.
- Raw spacing values remain in legacy files (1,652 matches, down from 1,914). The guard ratchet now locks 1,652; the rest need a screen-by-screen visual pass before migrating.
- Upstream pack text was not changed. Curated built-in descriptions were not rewritten to pass the imported-skill `reviewSkill` wording check.
- Not every one of the 248 shared/component files was individually traced; the deep pass covered the highest-traffic files and listed remaining findings under “Residual findings”.

## Executive summary

Overall readiness: **0.613 is ready for review and versioned for release. Preview and developer builds can run. Stable publishing stays blocked until a real 0.613 device or browser run is recorded.** No P0 blocker was found. All P1 findings are fixed, and all P2/P3 findings are fixed, guarded or listed with a clear next step. The remaining risk is visual/device breadth, not a known broken flow.

Top 3 systemic risks:
1. **No real device or browser run.** All UI checks are static and rendered-test based. A screen can pass tests and still need visual adjustment on a real phone or Windows size.
2. **Stable release gate closed.** Release evidence is still 0.613-bound with `testedDevices: []` and `deviceTests: not-run`. This pass did not change evidence files. Stable stays blocked until real runs are recorded.
3. **Legacy raw spacing.** 1,652 raw spacing values remain in older files. The guard blocks growth, but a visual pass is still needed to migrate them safely.

## Findings DS-01 to DS-14

| ID | Severity | Status |
|---|---|---|
| DS-01 | P1 High | Fixed: onboarding setup dot is a labelled 48 dp button. |
| DS-02 | P1 High | Fixed: AppSheet swipe-close calls `onClosed`, honours reduced motion and marks the sheet modal. |
| DS-03 | P1 High | Fixed: startup error screen with Try again. |
| DS-04 | P1 High | Fixed: startup runs once per launch; retry calls the initializer directly. |
| DS-05 | P1 High | Fixed: CustomAlert roles, labels, disabled loading state and 48 dp buttons. |
| DS-06 | P1 High | Fixed: Select roles, labels, empty state, reduced motion and 48 dp targets. |
| DS-07 | P2 Medium | Fixed: Undo bar buttons have roles and 48 dp targets. |
| DS-08 | P2 Medium | Fixed: EmptyState/ErrorState use 48 dp buttons and disabled state. |
| DS-09 | P2 Medium | Fixed: tab bar icon honours reduced motion. |
| DS-10 | P2 Medium | Fixed: `App.test.tsx` runs and covers startup restore, boot retry and run-once guard. |
| DS-11 | P2 Medium | Improved: Home and floating button use `SPACING`; total raw spacing count lowered to 1,652 and the guard ratchet now locks 1,652. Legacy migration remains. |
| DS-12 | P2 Medium | Fixed: top bar title long press is an accessible button with a named action. |
| DS-13 | P3 Low | Fixed: Settings and Tools library search have clear buttons and search keyboard options. |
| DS-14 | P1 High | Guarded: release evidence is 0.613-bound, old 0.0.604 records are history only, and the stable gate stays closed until real 0.613 device/browser runs are recorded. |

## Flow and coverage status

| Area | Status | Note |
|---|---|---|
| Onboarding, startup, lock, app shell | OK (static + tests) | Startup retry, run-once guard and global offline strip tested. No device run. |
| Home and Quick Home | OK (static + tests) | All Home subcomponents reviewed; new Home pass tests added. |
| Chat and team chat | OK (static + tests) | Chat screen, components and route reviewed; 166 ChatScreen tests pass. No device run. |
| Chats list, folders, desktop sidebar | OK (static + tests) | More button, right-click menu, Move to project and vault modal tested. |
| Skills screen, contracts, packs | OK (static + tests) | Search, filters, Needs setup, pack loading and contract tests pass. |
| Settings, Appearance, Models, Model Settings | OK (static + tests) | Settings/Appearance/Model suites pass; live preview tests added. |
| Agents, Artifacts, Atlas Hub, Workspace, Projects | OK (static + tests) | Core hub pass tests added. No device run. |
| Field, Compass, Statistics, Study, Emergency | OK (static + tests) | Field/data pass tests added. |
| Tools library, command palette, search, undo, sheets, alerts, selects | OK (static + tests) | Shared control and search suites pass. |
| Release / publish | BLOCKED (expected) | Evidence files are unchanged and still mark device tests not run. No workflow dispatched. |

Files reviewed in the final pass with no code change needed: `AgentsScreen`/`Agents` wrapper, `ArtifactsScreen`, `AtlasHubScreen` wrapper, Chat modal/widgets/message renderer/work details helpers, `ChatsSplitPane`, `ChatsTopBar`, `HomeGuidedWorkflows`, `HomeLaunchpadSections`, `HomeStartersSeeAll`, `ModelsScreen/FileSourcePanels` (rendered test added), `StatisticsScreen`, `TeamRunningBar`, `ToolAuditScreen`, `codeSandbox/SandboxPanels`, Compass `LevelView`/`PressureCard`/`SensorCards`/`swipe`, and most remaining logic/style helpers listed under `src/screens`.

## 2027-01-01 follow-up stability pass

- Nearby sync now reports background polling/sync failures in `lastError` and Offline device sync settings shows the issue with a **Try again** action. Retry restarts the local service when needed and clears the old error. `syncAll` errors are no longer swallowed.
- Settings → Diagnostics has a **Share diagnostic summary** action that sends the redacted build/device/settings summary through the share sheet. Copy details is still available.
- First steps on Home now has a **Try a skill** step, so the guided setup covers model, project, skill, pairing and backup.
- Decisions recorded: moving a chat out of a protected project keeps its own PIN protection (test added); Windows keeps Setup exe + portable exe + zip; the public release runbook is in `docs/PUBLIC_RELEASE_RUNBOOK.md`.
- No device evidence was added. The stable release gate remains closed.
- Local checks after this follow-up: `npx tsc --noEmit` passed; ESLint on all changed TS/TSX files passed (0 errors, 0 warnings); focused Jest suites for first-run, diagnostics, nearby sync, chat move and release gate passed (13 suites, 43 tests; plus the nearby sync UI retry test rerun after extraction). Full Jest baseline before this follow-up was 2,606 suites / 17,764 tests passed at `391f63944`; the full suite was not rerun for these follow-up edits.

## 2027-01-01 five-feature pass

- Offline device sync stores and shows a last successful sync time for each paired device, with plain wording and cleanup when a device is unpaired.
- "Share details" on errors now shares the plain explanation, redacted detail and redacted support logs. The same action is available on the crash screen. This is an upgrade to the existing `showError` button.
- Backup & sync has a **Backup status** card with last backup, last restore test, next automatic backup or due state, errors and a **Back up now** action.
- Home shows a short **What's new** card once after the installed build changes, with a link to the releases and a Dismiss action.
- Self-check has a **Release check** checklist for Android, Windows and Web. Ticks stay on the device and can be copied into a report; the report does not edit release evidence or open the stable gate.
- Product gap analysis and the swarm/integration plan are in `docs/PRODUCT_GAP_ANALYSIS_2027-01-01.md`.
- Local checks after this pass: `npx tsc --noEmit` passed; ESLint on all changed TS/TSX files passed (0 errors, 0 warnings); focused Jest suites passed (33 suites, 101 tests). Full Jest was not rerun for this follow-up; the baseline was 2,606 suites / 17,764 tests passed at `391f63944`.

## Residual findings and next steps

Residual findings outside this pass's edit scope:
- `chatStore.setConversationProject` keeps a chat's own seal/PIN when it moves out of a protected project. Decision: keep protection; remove the chat PIN separately when the person wants it gone. Test: `__tests__/integration/chat/chatOptionsMoveAndMenu.test.tsx`.
- `useChatOptions` mounts its dialog tree once per consumer (six screens). This works and is tested, but a single shared host would remove duplicate hidden modals in a later cleanup.
- Some shared components not in the named deep-pass files still have pressables without an explicit role or label. The deep pass fixed the heaviest files; a full scanner cleanup can continue file by file.
- `src/screens/HomeScreen/styles.ts` and older files still contain raw spacing values under the 1,652 ratchet.

Next steps before a stable claim (detailed steps in `docs/PUBLIC_RELEASE_RUNBOOK.md`):
1. Run a device/browser smoke pass on 0.613 (phone, tablet, Windows, web). Record real results in `docs/release-evidence/{android,windows,web}.json` and update rollback notes (DS-14).
2. Look at the new UI on a real screen: Skills search/filters and Needs setup, global offline strip and queued note, chat More/right-click/Move to project, Appearance live preview, Quick Home edit controls and the new Model Settings messages.
3. Burn down the remaining raw spacing values screen by screen with before/after screenshot checks, lowering `LEGACY_RAW_SPACING_BASELINE` as files migrate (DS-11).
4. Run `npm test` (including native Android/iOS checks) where toolchains are available, and record the results.
5. Address the remaining device-only gaps listed in `docs/PUBLIC_RELEASE_RUNBOOK.md` (real crash inputs, Android app control decision, Windows OCR fallback package, multi-pane planner).

## Release status for 0.613

- Version 0.613 is set in `package.json`, `package-lock.json`, `web/`, `desktop/`, `android/app/build.gradle`, iOS `MARKETING_VERSION`, and release notes in `docs/ATLAS_RELEASE_0.0.105.md`; version consistency passes.
- Release evidence in `docs/release-evidence/{android,windows,web}.json` is unchanged and bound to 0.613. `testedDevices` is empty and `checks.deviceTests` is `not-run`; the stable release gate stays closed until real 0.613 device/browser runs are recorded. Preview and developer builds can still be produced.
- Web deploys on merge to `main` (`atlas-web.yml`). Windows and Android releases need `workflow_dispatch` with `publish=true`; this workspace has no GitHub token to dispatch them. The stable channels reject the run while device tests are `not-run`.

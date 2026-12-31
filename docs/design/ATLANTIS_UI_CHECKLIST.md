# Atlantis UI and branding: what is done and what is left

Living checklist for the final UI/UX and branding work (The owner's spec, parts 1 to 15, and the addendum, parts 1 to 14). Update it in the same commit as the work.
Status: done (in code, tested), partial, not started, or unverified (in code, needs a real device or a person's eyes).

Branch: `claude/atlantis-ui` (integration). Platform threads branch from it and merge back into it. Nothing merges into `main`
until the overhaul is finished, audited and the owner says so; the rename ships with it.

## Foundation (this branch)

| Item | Status | Where / evidence |
|---|---|---|
| Atlantis name in app name, window titles, web manifest, About | done | from the rename work (PR #62), now on this branch |
| Atlas kept as the emergency agent, storage paths, package ids, update channels | done | unchanged by the rename |
| Atlantis symbol from the supplied icon picture, not a traced vector | done | `branding/source/atlantis-filled-rounded.jpg`, master `branding/atlantis-app-icon.png`, `src/design/AtlantisMark.tsx` |
| Launcher icons (adaptive picture, round, themed monochrome), splash, Windows .ico, web and iOS icons | done, unverified | `scripts/icon/make_icon.py` builds every size from the icon picture; how they look on a launcher needs a device |
| Theme touches: every palette has its own edge motif (Atlantis sea, Ocean fish, Sakura petals, Paper clip, Mocha cup, Neon glow and more); Retro desktop, Classic Mac, Green terminal and the 8-bit font use pixel art; Aero keeps its blurred blobs, bubbles and glass bars | done, unverified | `src/theme/themeMood.ts`, `src/components/ThemeAtmosphere.tsx`, `src/components/themeArt/*`; looks need a person's eyes on a device |
| Design tokens: breakpoints, sizes, radii, elevation, layers, motion, contrast | done | `src/design/tokens.ts`, `__tests__/unit/design` |
| Breakpoints from window metrics, never device names | done | `planShell` takes width, height and fold reports only |
| Fold reports from Jetpack WindowManager | done, unverified | `AtlasWindowInfoModule.kt`; compiles in CI; needs a foldable or the emulator's foldable profile |
| Shell planner: desktop sidebar, tablet rail with 2 or 3 panes, phone bottom bar, book and tabletop postures | done | `src/design/shell.ts`, tests prove no pane crosses a fold |
| Navigation driven by the shell, live on resize, rotation and fold | done | `AppNavigator` uses `useShell`; tests for phone and wide destinations |
| Phone bottom bar Chats, Projects, Agents, Tools, More; Easy Mode Home, Chats, More | done | `resolveShellNav`, AppNavigator tests |
| Person's own bar arrangement still wins; new items stay off for them | done | navBar tests |
| More page and Agents page (Atlas listed first) | done | `src/shell` |
| Emergency shortcut component, phone top bar | partial: the top bar shows only on More; the phone branch puts it on the other tab pages | `src/shell/EmergencyShortcut.tsx`, `ShellTopBar.tsx`, tests |
| Emergency shortcut mounted in the rail and the desktop sidebar | not started | platform threads (tablet, desktop) mount `EmergencyShortcut` |
| Atlantis default theme (light mist, dark navy from the icon, tide accent, Space Grotesk and Inter) | done | `src/theme/appearance.ts`, contrast tests |
| All existing themes kept: terminal, iMessage chat, retro, iOS and the rest | done | no theme removed; lookColours test covers every one |
| App theme, conversation look and workspace layout as separate layers, with project overrides | done | `appearanceLayers.ts`; Appearance screen groups |
| Project overrides applied when a project is open | partial | `resolveAppearance` exists and is tested; the screens thread wires it into project screens |
| Theme preview, effects on or off, motion (device, reduced, full), accent, density, light or dark | done | Appearance screen, tests |
| Reduced motion honoured by shared animations | partial | `useMotionReduced` in AnimatedPressable, AnimatedEntry, BlinkingCursor and screen and tab transitions; AppSheet, ThinkingIndicator and PulsatingIcon still animate |
| Design system guide for other threads | done | `docs/design/ATLANTIS_DESIGN_SYSTEM.md` |
| Widget host (addendum 2): one definition and one state shown inline, in a workspace tab or panel, or on its own screen; pin, fold, reopen, move, favourites, recents, search; agents open tools through `open_widget`, shown inline under the chat's messages (kept in memory only for private and PIN-locked chats; at most 50 unpinned instances saved) | done | `src/widgets/host`, `__tests__/rntl/widgets/widgetHost.test.tsx` |
| Built-in calculator on the widget host, usable without a model | done | `builtin/CalculatorWidget.tsx` |
| Shared state and unsaved-change warnings (addendum 12): widget edits and reported editors, Keep editing or Discard, window close guard (the Windows app asks before closing; `will-prevent-unload` in `desktop/main.cjs`) | done | `src/shell/unsavedChanges.ts`, widget host tests |
| Unsaved warnings wired into tab close, project switch, fold and rotate on each shell | done | `confirmDiscard` on every shell; one edited file is named once; `editorTabDrafts`, `ProjectDocumentDrafts`, `foldTransitions` tests |
| Named colours for fixed hues (addendum 13) and a codemod that moves raw colour literals onto them | done | `src/design/hues.ts`, `scripts/tokens` ran over 73 files; `__tests__/unit/design/noRawColours.test.ts` keeps raw colours out |
| Screenshots at nine window sizes and a live resize | done in CI | workflow `atlantis-ui-shots`, artifact `atlantis-ui-shots` |

## Platform work (parallel threads, merged here by this thread)

| Part | Thread branch | Status |
|---|---|---|
| 3 Windows desktop shell: menus, shortcuts, context menus, sidebar, inspector, dividers, tabs, palette, layouts, session restore, drag and drop, high DPI | #63 | merged |
| 4 Android phone: top bar, bottom nav, composer, bottom sheets, phone layouts for every area | #66 | merged |
| 5, 6 Tablets and foldables: two and three panes, fold and posture handling, state kept across changes | #65 | merged |
| 2, 9 to 13 Atlas workspace, agents, projects, home, settings categories, widgets and artifacts; addendum 3, 6 to 10 (Tools library, project dashboards, Model Manager, memory, Task Center, Home) | #64 | merged |
| Addendum 5: artifact library as a file workspace with document, spreadsheet and code editors | #67 | merged |
| Addendum 4 and 11: non-chat workspace layouts and the contextual assistant per platform | desktop, phone and tablet threads | merged |
| 14 Interaction polish: reduced motion reaches every animation, press and focus states from tokens, live resize | this thread | done |
| Full audit of the overhaul (#68), addendum 13 tokens and the ten workflows of addendum 14 | this thread | done in code; device checks below |

## Decisions made at integration

- Everyone moves to the Atlantis look and layout once, on upgrade (the owner, 2026-12-17). Saved and imported themes stay in Appearance. `__tests__/unit/theme/atlantisUpgrade.test.ts`.
- The widget host keeps one workspace presenter per shell (default, tablet, desktop), so a Windows window and a tablet split never take each other's presenter.
- Each Windows document, artifact and tool tab has its own screen (#69), so switching tabs keeps scroll place and edits; a closed tab's screen leaves the stack. Chats stay one screen.
- Every main phone page has the Atlantis top bar with the emergency shortcut (#70).
- Every tool and screen from before the redesign is in the Tools library (41 were reachable only by search). `everyToolReachable.test.ts` fails when a screen has no entry point.
- The Tools library opens with a Widgets group (Create a widget, the home-screen designer, every starter, every saved design), and Home always offers Create a widget. `widgetsShelf.test.tsx`.

## The ten workflows of addendum 14

| Workflow | Where it is checked in code |
|---|---|
| 1 Launch a tool without a chat | Tools library tab and sidebar; `opens a tool larger as a workspace tab ... no chat needed` |
| 2 Open and edit a document | `ProjectDocumentDrafts`, `edits spreadsheet cells directly and works out the formulas` |
| 3 Two resources side by side | `shows the chat and the open document side by side on a wide screen`, `shows a tool beside the main tab` |
| 4 Expand an inline widget into a workspace | `shares one state between the inline card and the workspace tab`, `expanding reuses the same instance` |
| 5 Navigate the artifact library | `picks a project in the library and lists its files and documents`, `fileWorkspace` tests |
| 6 Manage an installed model | `shows each downloaded model with its state and loads, unloads and frees memory` |
| 7 Review project knowledge | `lists, searches and corrects remembered facts, and says what each kind of chat can read` |
| 8 Open and manage tasks | `shows running and failed work, cancels, retries and dismisses` |
| 9 Switch projects without losing work | `keeps unsaved edits across a tab switch`, `never closes a tab with unsaved work`, fold and rotate drafts |
| 10 Atlas emergency workspace offline | `opens emergency help first from the Atlas workspace and keeps the offline library there` |

Each one still needs a look on a real phone, tablet, foldable and Windows PC; see `DEVICE_TEST_SCRIPT.md`.

## Needs a real device or the owner (marked unverified until then)

- Launcher icon look on Android launchers (adaptive mask shapes, themed icons on Android 13 and later).
- Fold and posture changes on a real foldable (cover screen, book, tabletop); drafts and scroll kept across them.
- Windows high-DPI rendering at 125%, 150% and 200% scaling, and the taskbar and installer icons.
- Touch target and font-scale checks at 200% system font on a phone.
- Real performance of effects and motion on a low-end phone.

# Atlantis UI and branding: what is done and what is left

Living checklist for the final UI/UX and branding work (Alex's spec, parts 1 to 15). Update it in the same commit as the work.
Status: done (in code, tested), partial, not started, or unverified (in code, needs a real device or a person's eyes).

Branch: `claude/atlantis-ui` (integration). Platform threads branch from it and merge back into it. Nothing merges into `main`
until the overhaul is finished, audited and Alex says so; the rename ships with it.

## Foundation (this branch)

| Item | Status | Where / evidence |
|---|---|---|
| Atlantis name in app name, window titles, web manifest, About | done | from the rename work (PR #62), now on this branch |
| Atlas kept as the emergency agent, storage paths, package ids, update channels | done | unchanged by the rename |
| Atlantis symbol from Alex's artwork, traced to vector | done | `branding/source`, `branding/atlantis-mark.svg`, `src/design/atlantisMarkPath.ts` |
| Launcher icons (adaptive, round, themed monochrome), splash, Windows .ico, web and iOS icons | done, unverified | `scripts/icon/make_icon.py`; Android vectors compile in CI; how they look on a launcher needs a device |
| Design tokens: breakpoints, sizes, radii, elevation, layers, motion, contrast | done | `src/design/tokens.ts`, `__tests__/unit/design` |
| Breakpoints from window metrics, never device names | done | `planShell` takes width, height and fold reports only |
| Fold reports from Jetpack WindowManager | done, unverified | `AtlasWindowInfoModule.kt`; compiles in CI; needs a foldable or the emulator's foldable profile |
| Shell planner: desktop sidebar, tablet rail with 2 or 3 panes, phone bottom bar, book and tabletop postures | done | `src/design/shell.ts`, tests prove no pane crosses a fold |
| Navigation driven by the shell, live on resize, rotation and fold | done | `AppNavigator` uses `useShell`; tests for phone and wide destinations |
| Phone bottom bar Chats, Projects, Agents, Tools, More; Easy Mode Home, Chats, More | done | `resolveShellNav`, AppNavigator tests |
| Person's own bar arrangement still wins; new items stay off for them | done | navBar tests |
| More page and Agents page (Atlas listed first) | done | `src/shell` |
| Emergency shortcut component, phone top bar | done | `src/shell/EmergencyShortcut.tsx`, `ShellTopBar.tsx`, tests |
| Emergency shortcut mounted in the rail and the desktop sidebar | not started | platform threads (tablet, desktop) mount `EmergencyShortcut` |
| Atlantis default theme (light mist, dark navy from the icon, tide accent, Space Grotesk and Inter) | done | `src/theme/appearance.ts`, contrast tests |
| All existing themes kept: terminal, iMessage chat, retro, iOS and the rest | done | no theme removed; lookColours test covers every one |
| App theme, conversation look and workspace layout as separate layers, with project overrides | done | `appearanceLayers.ts`; Appearance screen groups |
| Project overrides applied when a project is open | partial | `resolveAppearance` exists and is tested; the screens thread wires it into project screens |
| Theme preview, effects on or off, motion (device, reduced, full), accent, density, light or dark | done | Appearance screen, tests |
| Reduced motion honoured by shared animations | done | `useMotionReduced` in AnimatedPressable, AnimatedEntry, BlinkingCursor |
| Design system guide for other threads | done | `docs/design/ATLANTIS_DESIGN_SYSTEM.md` |
| Screenshots at nine window sizes and a live resize | done in CI | workflow `atlantis-ui-shots`, artifact `atlantis-ui-shots` |

## Platform work (parallel threads, merged here by this thread)

| Part | Thread branch | Status |
|---|---|---|
| 3 Windows desktop shell: menus, shortcuts, context menus, sidebar, inspector, dividers, tabs, palette, layouts, session restore, drag and drop, high DPI | `claude/atlantis-ui-desktop` | in progress |
| 4 Android phone: top bar, bottom nav, composer, bottom sheets, phone layouts for every area | `claude/atlantis-ui-phone` | in progress |
| 5, 6 Tablets and foldables: two and three panes, fold and posture handling, state kept across changes | `claude/atlantis-ui-tablet` | in progress |
| 2, 9 to 13 Atlas workspace, agents, projects, home, settings categories, widgets and artifacts | `claude/atlantis-ui-screens` | in progress |
| 14 Interaction polish | this thread, after the merges | not started |
| Full audit of the overhaul | this thread, last | not started |

## Needs a real device or Alex (marked unverified until then)

- Launcher icon look on Android launchers (adaptive mask shapes, themed icons on Android 13 and later).
- Fold and posture changes on a real foldable (cover screen, book, tabletop); drafts and scroll kept across them.
- Windows high-DPI rendering at 125%, 150% and 200% scaling, and the taskbar and installer icons.
- Touch target and font-scale checks at 200% system font on a phone.
- Real performance of effects and motion on a low-end phone.

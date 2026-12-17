# Atlantis design system and adaptive shell

The foundation every platform layout builds on. Read this before changing a screen, a navigation pattern or a style.
It extends `VISUAL_HIERARCHY_STANDARD.md` and `DESIGN_PHILOSOPHY_SYSTEM.md`; where they differ on navigation or layout, this file wins.

## Where things live

| What | File | Notes |
|---|---|---|
| Tokens: breakpoints, radii, sizes, elevation, motion, layers, a11y, contrast | `src/design/tokens.ts` | Pure values. Spacing and type scale are `SPACING` / `TYPOGRAPHY` from `src/constants`, re-exported here. |
| Shell plan: which navigation, how many panes, where the fold is | `src/design/shell.ts` (`planShell`) | Pure. Tested in `__tests__/unit/design/shell.test.ts`. |
| Live shell for the current window | `src/design/useShell.ts` (`useShell()`) | Re-plans on resize, rotation, fold and unfold. |
| Fold reports (Android) | `src/design/windowInfo.ts` + `android/.../windowinfo/AtlasWindowInfoModule.kt` | Jetpack WindowManager. Other platforms report no folds. |
| Workspace layout prefs (sidebar collapsed, inspector open) | `src/design/shellPrefs.ts` | Saved per device. |
| Reduced motion | `src/design/motion.ts` (`useMotionReduced`, `useMotionDuration`) | The Appearance setting wins over the system setting. |
| Brand mark | `src/design/AtlantisMark.tsx` (`AtlantisMark`, `AtlantisWordmark`, `BRAND`) | Vector, matches the launcher icon. |
| Colours | `useTheme().colors` | Never hardcode. The Atlantis palette is only the default theme. |
| Theme layers and project overrides | `src/theme/appearanceLayers.ts` | `splitAppearance`, `withLayer`, `resolveAppearance`. |
| Destinations | `src/utils/navBar.ts` (`NAV_ITEMS`, `resolveShellNav`), `src/shell/destinations.ts` | One map from destination to screen. |
| Shared list of places | `src/shell/DestinationList.tsx` | More, Agents, any overflow list. |

## Breakpoints (window width in dp, never device model)

| Class | Width | Touch screens | Windows app |
|---|---|---|---|
| compact | < 600 | Phone: top bar, bottom navigation, one pane | Sidebar collapsed to an icon rail |
| medium | 600 to 839 | Rail, one pane (two if a fold splits the screen) | Icon rail |
| expanded | 840 to 1199 | Rail, two panes | Sidebar from 900dp |
| large | 1200 to 1599 | Rail, two panes (three with the inspector open) | Sidebar, workspace, optional inspector |
| extraLarge | 1600 and up | Rail, three panes | Same as large |

A pane is never narrower than 320dp (`SIZES.minPane`); when the window is too small, panes are dropped, not squeezed.

## Foldables

- Cover screen: phone layout (it is compact).
- Unfolded flat with no separating fold: laid out by width like a tablet.
- Book posture or a hinge: one pane each side of the fold, split exactly at the fold, with the hinge width kept clear.
- Tabletop (horizontal fold, half open): content above the fold, controls below.
- Nothing may straddle a fold: `crossesFold(rect, fold)` is there for tests.

## Keeping state across layout changes

`useShell()` only re-plans the frame. Screens must stay mounted across a resize, fold or rotation, so drafts, scroll
positions and open documents survive. Rules for screen code:

- Never key a screen or a list on the layout (no `key={plan.kind}`), and never swap one screen component for another by width.
  Change styles and which panes are visible instead.
- Keep drafts in a store (the chat composer already does), not in component state that a remount loses.
- A pane that is hidden by a smaller window keeps its selection in a store so it comes back when the window grows.

## Navigation destinations

- Windows: Home, Chats, Projects, Agents, Artifacts, Tools, Tasks, Settings. Never the phone bar.
- Phone: Chats, Projects, Agents, Tools, More (Settings, Home and the rest are in More).
- Tablet and unfolded rail: the Windows list.
- Easy Mode (Appearance > Easy mode): phone Home, Chats, More; wide Home, Chats, Projects, Settings.
- If the person arranged the bar themselves (Settings > Bottom bar), their arrangement wins; items added later stay off until they turn them on.
- The emergency shortcut (`openEmergency` in `src/shell/destinations.ts`) is always one tap away: the More page, the Agents page, and the platform shells must each carry it.

## Theme layers

A look has three independent layers; a skin sets all three as a starting point, then each can change alone.

- App theme: skin, palette, accent, font, text size, corner shape, background picture, effects, motion, imported theme.
- Conversation appearance: `chatLayout` (Clean, Bubbles, iMessage, Text message, WhatsApp, Messenger, Telegram, Discord).
- Workspace layout: `layoutMode` (Standard, Simple, Compact, Colorful, Grid, Easy) and density.

Terminal theme with iMessage chat, or Atlantis with Discord-style rows, are both valid. Use `withLayer` to change one layer.
A project may override any layer with `resolveAppearance(personLook, project.appearance)`.

Defaults: palette `atlantis`, accent `tide`, font `atlas` (Space Grotesk headings, Inter text), chat `clean`.
A person who chose anything keeps it.

## Sizes and accessibility

- Touch targets 48dp (`SIZES.touchTarget`), pointer targets 32dp; `useShell().targetSize` gives the right one.
- Text and accent colours meet WCAG AA (4.5:1) on the Atlantis surfaces; tested in `__tests__/unit/design/atlantisTheme.test.ts`.
  New colour pairs should be checked with `contrastRatio`.
- Every pressable has `accessibilityRole` and a label; icon-only buttons need `accessibilityLabel`.
- Layouts must survive font scale up to 2x (`A11Y.maxFontScale`): no fixed heights on text rows; use `minHeight`.
- Keyboard focus must be visible: `colors.borderFocus`, 2dp (`A11Y.focusRingWidth`).

## Motion

Durations from `MOTION.duration` (120, 200, 300ms). With reduced motion (system setting, or Appearance > Motion), every
duration is 0 and movement becomes a cross-fade or nothing. Use `useMotionDuration('normal')` rather than a number.

## Effects

`appearance.effects === false` flattens every shadow and glow (`theme.shadows` become transparent, `shape.shadow = 'none'`).
Components read shadows from the theme, so they follow automatically.

## Widgets: one tool, three presentations (`src/widgets/host`)

- Define a tool once with `registerWidget({ id, title, description, icon, category, kind, presentations, initialState, component })`.
  `category` is one of the Tools library groups (`TOOL_CATEGORIES`). `kind: 'utility'` with a `route` reuses an existing screen
  (Model Manager, memory, diagnostics, Task Center) as the standalone presentation.
- Show an instance anywhere with `<WidgetFrame instanceId presentation="inline" | "workspace" | "standalone" />`. Every frame of
  the same instance shares one state (`useWidgetInstances`), so expanding, moving to a tab, pinning or reopening never copies it.
- Expand: `presentWidget(instance, go)`. Phones open the `Widget` screen; wide shells call `setWorkspacePresenter` once to open
  the same instance in a tab or panel instead.
- Pin, place and recents: `setPinned(id, true, 'home' | 'project:<id>')`, `pinnedIn(instances, place)`, `placedIn(...)` for the
  widgets an agent opened in a chat (`chat:<id>`), `favorites` and `recent` for the Tools library.
- Widgets work through their own controls. Agents can open an `agentInvokable` widget with the `open_widget` tool (tool group
  "Open tools"); `fromAgent` turns their arguments into a starting state and must not run AI.

## Unsaved changes (`src/shell/unsavedChanges.ts`)

- An editor reports unsaved work with `useUnsaved.getState().markUnsaved(id, label)` and clears it on save. Widget instances
  report themselves through `setState(..., { dirty: true })` and `markSaved()`.
- Anything that would drop work (closing a tab, switching projects, leaving an editor) wraps the step in
  `confirmDiscard({ proceed, filter, action })`. It goes ahead at once when nothing matching is unsaved.
- Web and Windows ask before the window closes while anything is unsaved (`startUnsavedWindowGuard`, started at launch).
- Resizing, rotating and folding never need a warning: keep screens mounted and keep edits in a store.

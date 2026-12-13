# Customizable widgets (plan and first version)

Status: first version built, not yet checked on a phone. The design format and its checks are in `src/widgets/design.ts`. The designer
screen is `src/widgets/WidgetDesignerScreen.tsx` (Home, "Widget designer"). The third native widget, `AtlasCustomWidgetProvider.kt`,
draws a title and body lines with the chosen text colors, background, opacity and padding. In the launcher it is listed as "Atlas custom
widget"; the other two are "Atlas next up" and "Atlas offline feed". Free placement of elements, per-element sizes and fonts are not built.

Built in the first version: element list (add, remove, reorder), sources (next tasks, feed theme, feed posts, today's date),
permissions for schedule and GitHub, live preview that ignores stale results, a design that is cleaned before it reaches the phone,
and a redraw whenever the design changes and every 15 minutes. GitHub sources and calendar are not wired to a source yet.

## Goal

A home-screen widget the person can shape the way KWGT lets them: the size, the background, the text, which live values
appear and in what order. Every design is saved as data, so a change to a design never needs a new app build.

## How it works

1. **Design (data).** A `WidgetDesign` says the widget size (small, wide, large), the background color and opacity, the padding,
   and a list of elements (text, list, divider). Each element may name a data source. Colors are `#RRGGBB` only.
2. **Data sources (code).** A `DataSource` is a named read: `nextUp` (the schedule), `openPullRequests`, `failedRuns`, and later
   calendar, battery, storage, or a chosen chat or document. Each source declares the permissions it needs.
3. **Resolve.** `resolveDesign` reads each source the design uses and returns what to draw. A source the person has not
   allowed shows a "blocked" element with the reason, so a missing permission is visible on the widget.
4. **Render (native, not built).** The Android widget draws the resolved elements. It receives JSON, the same way the current
   widget receives `{title, lines}` today. The iOS widget is out of scope for now.
5. **Designer (screen, not built).** A screen lists the elements, lets the person add, remove and reorder them, and shows a
   live preview from `resolveDesign`. Saved designs are kept in the app store, the same way the current widget content is.

## Permissions

| Permission | Covers | Asked when |
|---|---|---|
| `schedule` | Scheduled tasks and reminders | First time a design uses a schedule source |
| `github` | Open pull requests and failed runs (needs the saved token) | First time a design uses a GitHub source |
| `calendar` | Today's calendar events | Not yet built |
| `location` | Weather and distance | Not yet built |

Rules:
- A source is read only when every permission it needs is granted. There are no silent reads.
- Permissions are granted in the app, per permission, and can be revoked in the same place.
- A revoked permission turns the elements that use it into "blocked" elements on the next redraw.

## Items still needed

- **Native renderer (Android).** `AtlasWidgetModule.kt` and `AtlasWidgetProvider.kt` must read the resolved JSON and draw
  text, lists and dividers with the sizes and colors given. Each size needs its own widget info XML.
- **Designer screen.** Element list with add, remove and reorder; a color picker limited to hex input; a size selector; a
  preview that uses the real `resolveDesign`.
- **Permission store.** A persisted record of granted permissions, with a screen to grant and revoke them.
- **Redraw path.** The existing `startWidgetSync` pushes content on every change. It needs to push resolved elements instead,
  and re-resolve when the schedule, GitHub data or a permission changes.
- **Tests.** One rendered test per fix, as the project requires: add an element in the designer, see it on the preview, and see
  a blocked element when its permission is off.

## Open decisions

1. **Refresh rate.** Android redraws a widget on a schedule of at least 30 minutes. Live values (next task, failed runs) need
   either an alarm-driven redraw or a shorter interval. The alarm path exists (`AtlasTaskAlarms`), so reusing it is the likely
   choice.
2. **Fonts.** Custom font files would need to ship in the APK. The first version should offer the built-in fonts only.
3. **Sharing designs.** Designs are plain JSON, so export and import are cheap. Whether to offer a shared gallery is a later
   decision.
4. **Size of the first version.** The likely cut is three fixed layouts (small, wide, large) with a color and font picker, and
   no free placement of elements.

# Canvas widget

A second Android home-screen widget ("Atlas canvas") that works like KWGT: layers placed freely on a canvas, drawn by the phone
as one picture. The model designs it with the `canvas_widget_show` (read only) and `design_canvas_widget` (asks first) tools; the
person fine-tunes it in Settings > Canvas widget. The older text-and-list widget (`src/widgets/design.ts`) is unchanged.

## Pieces

| Piece | Where |
| --- | --- |
| Design format, checks, defaults | `src/widgets/canvas/canvasDesign.ts` |
| Formulas (`$df(HH:mm)$`, `$bi(level)$`, `$src(nextUp, 1)$`, sums, `if`, text helpers) | `formula.ts`, `formulaFunctions.ts`, `values.ts`, `dateFormat.ts` |
| Data sources (designer sources plus weather, recent chats, mini-apps), battery, storage | `canvasSources.ts` |
| Design to drawable JSON | `resolveCanvas.ts` |
| Saved design and permissions (`atlas-canvas-widget`) | `canvasStore.ts` |
| Push to the phone, refresh every 15 minutes | `canvasSync.ts` |
| Model tools | `canvasTool.ts` |
| Tap kinds and their checks | `canvasTaps.ts`, `android/.../AtlasCanvasTaps.kt` |
| Apps a tap can open, saved task names | `canvasApps.ts` |
| Designer screen and preview | `CanvasDesignerScreen.tsx`, `LayerEditor.tsx`, `TapPicker.tsx`, `CanvasPreview.tsx` |
| Native drawing and the widget | `android/.../AtlasCanvasRenderer.kt`, `AtlasCanvasWidgetProvider.kt`, `res/layout/atlas_canvas_widget.xml` |

## What it can do

- Layers: shape (rect, oval, line), text, icon (Feather or Material), picture, progress (ring or bar). Drawn first to last.
- Each layer: position, size, rotation, opacity, hidden, a show-when formula (`visible`), tap action.
- Colors and icon names can be formulas too (`$if(bi(level) < 20, "#EF4444", "#34D399")$`, `$src(weather, 6)$` for the
  weather icon). Text draws emoji and any Unicode symbol as it is.
- Fills: solid or linear gradient (2 to 4 colors, angle 0 = left to right, 90 = top to bottom). Rounded corners, outlines, shadows.
- Text: five font families, a font file, bold, italic, alignment, line limit with an ellipsis.
- Taps (the whole widget is one picture, so any layer can be a button). A 4 by 4 grid of tap areas sits over the picture; each
  does the tap of the top layer under its middle, or the widget's own `tap`:
  - `refresh`; an Atlas page (`atlas://app/<page>`); a website (`https://...`);
  - `ask:<question>` opens a new chat with the question typed in (not sent);
  - `run:<task name>` opens Schedule and asks before running that saved task (any app can open an atlas:// link, so it never
    runs without the tap on Run);
  - `app:<package>` opens another app (the designer and `canvas_widget_show action apps` list them);
  - `system:<action>`: torch, play_pause, next_track, previous_track, volume_up, volume_down and mute act in place; camera,
    alarms, dialer, calendar, contacts, maps and settings pages (wifi, bluetooth, display, sound, battery, location, dnd,
    airplane, data, apps) open;
  - `intent:android.settings.<NAME>` opens any Android settings page; `tel:` opens the dialer (it never calls); `geo:` opens maps.
- Formulas are worked out in the app. The time (`df`) and the battery (`bi`) are left as live markers
  (`\u0001df:HH:mm\u0002`) that the phone fills in at each redraw, so a clock ticks with the app closed: the widget sets an
  inexact alarm each minute while a clock is shown, every 15 minutes for the battery alone.

## Limits and what is still to do

- The picture sent to the launcher is capped at about 220,000 pixels (a widget update may carry about 1 MB), so a very large
  widget on a dense screen looks slightly soft.
- Taps resolve to a 4 by 4 grid, so a small button between grid cells may not get its own tap.
- The preview wraps text only at new lines; the phone also wraps at the layer width.
- Color, icon and show-when formulas are worked out when the app sends the design (on a change and every 15 minutes while the
  app runs), not at the phone's minute redraw, so a rule on the battery can lag by up to 15 minutes.
- The torch tap keeps the last state it set; if the torch was turned off elsewhere it takes two taps.
- Not built: animations, scroll lists, more than one canvas design at a time.
- The Kotlin code has not been compiled or run on a device yet.

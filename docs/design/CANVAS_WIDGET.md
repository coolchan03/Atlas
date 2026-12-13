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
| Designer screen and preview | `CanvasDesignerScreen.tsx`, `LayerEditor.tsx`, `CanvasPreview.tsx` |
| Native drawing and the widget | `android/.../AtlasCanvasRenderer.kt`, `AtlasCanvasWidgetProvider.kt`, `res/layout/atlas_canvas_widget.xml` |

## What it can do

- Layers: shape (rect, oval, line), text, icon (Feather or Material), picture, progress (ring or bar). Drawn first to last.
- Each layer: position, size, rotation, opacity, hidden, tap action.
- Fills: solid or linear gradient (2 to 4 colors, angle 0 = left to right, 90 = top to bottom). Rounded corners, outlines, shadows.
- Text: five font families, a font file, bold, italic, alignment, line limit with an ellipsis.
- Taps: `refresh`, an app page (`atlas://app/<page>`) or an `https://` address. A 4 by 4 grid of tap areas sits over the picture;
  each opens the tap of the top layer under its middle.
- Formulas are worked out in the app. The time (`df`) and the battery (`bi`) are left as live markers
  (`\u0001df:HH:mm\u0002`) that the phone fills in at each redraw, so a clock ticks with the app closed: the widget sets an
  inexact alarm each minute while a clock is shown, every 15 minutes for the battery alone.

## Limits and what is still to do

- The picture sent to the launcher is capped at about 220,000 pixels (a widget update may carry about 1 MB), so a very large
  widget on a dense screen looks slightly soft.
- Taps resolve to a 4 by 4 grid, so a small button between grid cells may not get its own tap.
- The preview wraps text only at new lines; the phone also wraps at the layer width.
- Not built: animations, scroll lists, per-element visibility formulas, more than one canvas design at a time, music controls.
- The Kotlin code has not been compiled or run on a device yet.

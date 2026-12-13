/**
 * Keeps the placed canvas widgets current: draws the design whenever it or its permissions change, and every 15 minutes for
 * data sources. The time and the battery are redrawn by the phone itself (each minute while a clock is shown), so the app does
 * not need to run for a clock to tick. Off where the phone has no widget support.
 */
import { NativeModules } from 'react-native';
import { useCanvasWidget } from './canvasStore';
import { resolveCanvas } from './resolveCanvas';

type WidgetModule = { setCanvasContent?: (json: string) => Promise<boolean> };

/** Hands the drawn design to the native widget. False where there is no widget support or the phone refused it. */
export async function pushCanvasWidget(): Promise<boolean> {
  const module = NativeModules.AtlasWidgets as WidgetModule | undefined;
  if (!module?.setCanvasContent) return false;
  try {
    const { design, granted } = useCanvasWidget.getState();
    const { render } = await resolveCanvas(design, new Set(granted));
    const { errors: _errors, ...forPhone } = render;
    return await module.setCanvasContent(JSON.stringify(forPhone));
  } catch {
    return false; // a failed redraw must not break the app
  }
}

const REFRESH_MS = 15 * 60 * 1000;
let started = false;

export function startCanvasWidget(): void {
  if (started) return;
  started = true;
  const module = NativeModules.AtlasWidgets as WidgetModule | undefined;
  if (!module?.setCanvasContent) return;
  void pushCanvasWidget();
  useCanvasWidget.subscribe((st, prev) => { if (st.design !== prev.design || st.granted !== prev.granted) void pushCanvasWidget(); });
  setInterval(() => { void pushCanvasWidget(); }, REFRESH_MS);
}

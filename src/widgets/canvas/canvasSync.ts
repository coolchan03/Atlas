/**
 * Keeps the placed canvas widgets current. Every design the person keeps (the one being edited and each saved one) is worked out
 * and sent to the phone under its own id, so each placed widget can show a different design; the one being edited goes last, so
 * a newly placed widget starts with it. Sent again when a design or a permission changes, every 15 minutes while the app runs,
 * and about hourly while it is closed (the AtlasCanvasRefresh task the phone starts). The time, the battery, music and
 * notifications are redrawn by the phone itself, so a clock ticks without the app.
 */
import { NativeModules } from 'react-native';
import { useCanvasWidget } from './canvasStore';
import { useCanvasLibrary } from './canvasLibrary';
import { resolveCanvas } from './resolveCanvas';
import type { CanvasDesign } from './canvasDesign';
import type { CanvasPermission } from './canvasSources';

export interface PlacedCanvas { widget: number; design: string; name: string }

type WidgetModule = {
  setCanvasContent?: (json: string) => Promise<boolean>;
  setCanvasDesign?: (json: string) => Promise<string>;
  removeCanvasDesign?: (id: string) => Promise<boolean>;
  assignCanvasWidget?: (widgetId: number, designId: string) => Promise<boolean>;
  listCanvasWidgets?: () => Promise<string>;
  pinCanvasWidget?: (designId: string) => Promise<boolean>;
  openNotificationAccess?: () => Promise<boolean>;
};

const native = (): WidgetModule | undefined => NativeModules?.AtlasWidgets as WidgetModule | undefined;

/** Every design to keep on the phone, each id once: saved ones first, the one being edited last (it wins over a saved copy). */
export function designsToSend(current: CanvasDesign, saved: CanvasDesign[]): CanvasDesign[] {
  const others = saved.filter((d, i) => d.id !== current.id && saved.findIndex((x) => x.id === d.id) === i);
  return [...others, current];
}

async function sendOne(module: WidgetModule, design: CanvasDesign, granted: ReadonlySet<CanvasPermission>): Promise<boolean> {
  const { render } = await resolveCanvas(design, granted);
  const { errors: _errors, ...forPhone } = render;
  const json = JSON.stringify(forPhone);
  if (module.setCanvasDesign) { await module.setCanvasDesign(json); return true; }
  return (await module.setCanvasContent?.(json)) ?? false;
}

/** Works out every design and hands each to the native widget. False where there is no widget support or nothing could be sent. */
export async function pushCanvasWidget(): Promise<boolean> {
  const module = native();
  if (!module?.setCanvasContent && !module?.setCanvasDesign) return false;
  const { design, granted } = useCanvasWidget.getState();
  const saved = useCanvasLibrary.getState().saved.map((s) => s.design);
  const allowed = new Set(granted);
  let sent = 0;
  for (const d of designsToSend(design, module.setCanvasDesign ? saved : [])) {
    try { if (await sendOne(module, d, allowed)) sent += 1; } catch { /* one bad design must not stop the others */ }
  }
  return sent > 0;
}

/** Placed canvas widgets and the design each shows; empty where the phone has none or no widget support. */
export async function placedCanvasWidgets(): Promise<PlacedCanvas[]> {
  try {
    const raw = await native()?.listCanvasWidgets?.();
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((p): p is PlacedCanvas => !!p && typeof (p as PlacedCanvas).widget === 'number') : [];
  } catch {
    return [];
  }
}

/** Shows a design on one placed widget. */
export async function showOnWidget(widget: number, designId: string): Promise<boolean> {
  try { return (await native()?.assignCanvasWidget?.(widget, designId)) ?? false; } catch { return false; }
}

/** Asks the home screen to place a new canvas widget with this design. False where the launcher cannot. */
export async function placeOnHomeScreen(designId: string): Promise<boolean> {
  await pushCanvasWidget();
  try { return (await native()?.pinCanvasWidget?.(designId)) ?? false; } catch { return false; }
}

/** Opens Android's page for letting Atlas read music and notifications. */
export async function openNotificationAccess(): Promise<boolean> {
  try { return (await native()?.openNotificationAccess?.()) ?? false; } catch { return false; }
}

/** Tells the phone a saved design is gone, so it stops keeping it. */
export async function forgetOnPhone(id: string): Promise<void> {
  try { await native()?.removeCanvasDesign?.(id); } catch { /* nothing to undo */ }
}

const REFRESH_MS = 15 * 60 * 1000;
let started = false;

export function startCanvasWidget(): void {
  if (started) return;
  started = true;
  const module = native();
  if (!module?.setCanvasContent && !module?.setCanvasDesign) return;
  void pushCanvasWidget();
  useCanvasWidget.subscribe((st, prev) => { if (st.design !== prev.design || st.granted !== prev.granted) void pushCanvasWidget(); });
  useCanvasLibrary.subscribe((st, prev) => {
    if (st.saved === prev.saved) return;
    const kept = new Set(st.saved.map((s) => s.design.id));
    const current = useCanvasWidget.getState().design.id;
    prev.saved.forEach((s) => { if (!kept.has(s.design.id) && s.design.id !== current) void forgetOnPhone(s.design.id); });
    void pushCanvasWidget();
  });
  const timer = setInterval(() => { void pushCanvasWidget(); }, REFRESH_MS);
  (timer as { unref?: () => void }).unref?.(); // never keeps Node alive in tests
}

/** Waits until a persisted store has read what it saved, up to a few seconds. */
function hydrated(store: { persist: { hasHydrated: () => boolean; onFinishHydration: (f: () => void) => () => void } }): Promise<void> {
  if (store.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = store.persist.onFinishHydration(() => { stop(); resolve(); });
    setTimeout(resolve, 5000);
  });
}

/** The phone's hourly task while the app is closed: read the data again (weather, calendar, web) and send every design. */
export async function runCanvasRefresh(): Promise<void> {
  await Promise.all([hydrated(useCanvasWidget), hydrated(useCanvasLibrary)]);
  await pushCanvasWidget();
}

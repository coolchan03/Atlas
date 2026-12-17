/**
 * Pushes the widget content to the phone whenever it changes. Off where the phone has no widget support (the native module is
 * missing), so nothing else needs to know whether a widget exists.
 */
import { NativeModules } from 'react-native';
import { useWidgetContent } from './store';
import { widgetJson, type WidgetContent } from './contract';

/** Hands one content to the native widget. True when the phone accepted it. */
export async function pushWidget(content: WidgetContent): Promise<boolean> {
  try {
    // NativeModules can be gone (a test environment already torn down), so even reading it stays inside the try.
    const module = NativeModules?.AtlasWidgets as { setContent?: (json: string) => Promise<boolean> } | undefined;
    if (!module?.setContent) return false;
    return await module.setContent(widgetJson(content));
  } catch {
    return false; // the widget is a convenience: a failed redraw must not break the app
  }
}

let started = false;
/** Pushes the current content now, then again on every change. Safe to call more than once. */
export function startWidgetSync(): void {
  if (started) return;
  started = true;
  void pushWidget(useWidgetContent.getState().content);
  useWidgetContent.subscribe((st, prev) => {
    if (st.content !== prev.content) void pushWidget(st.content);
  });
}

/** Screenshot-backed visual fallback helpers. The host WebView supplies the screenshot, locator and tap primitives. */
type VisualBridge = {
  captureScreenshot?: () => BrowserScreenshot | Promise<BrowserScreenshot>;
  locateVisual?: (query: string, screenshot: BrowserScreenshot) => VisualPoint | null | Promise<VisualPoint | null>;
};

export interface BrowserScreenshot {
  /** Base64 image data, or a full data URL. */
  data?: string;
  dataUrl?: string;
  width: number;
  height: number;
  capturedAt?: number;
}

export interface VisualPoint { x: number; y: number }

export const VISUAL_UNAVAILABLE = 'This browser view cannot take screenshots or find controls by image, so the visual fallback is not available. Ask the person to use the browser window.';
export const VISUAL_STALE = 'The screenshot is too old to use safely. Take a new screenshot and find the control again.';
const MAX_SCREENSHOT_AGE_MS = 30_000;

/** Checks a screenshot from the bridge. Throws a clear error when it is missing or unusable. */
export function validateScreenshot(raw: unknown): BrowserScreenshot {
  if (!raw || typeof raw !== 'object') throw new Error('The browser returned no screenshot for the visual fallback.');
  const item = raw as Record<string, unknown>;
  const width = Number(item.width);
  const height = Number(item.height);
  const data = typeof item.data === 'string' && item.data.length > 0 ? item.data : undefined;
  const dataUrl = typeof item.dataUrl === 'string' && item.dataUrl.length > 0 ? item.dataUrl : undefined;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || (!data && !dataUrl)) {
    throw new Error('The browser returned an unusable screenshot for the visual fallback.');
  }
  const capturedAt = typeof item.capturedAt === 'number' && Number.isFinite(item.capturedAt) ? item.capturedAt : Date.now();
  return { width, height, ...(data ? { data } : {}), ...(dataUrl ? { dataUrl } : {}), capturedAt };
}

/** Checks coordinates from the visual locator. Returns null when they are outside the screenshot. */
export function validateVisualPoint(raw: unknown, screenshot: BrowserScreenshot): VisualPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const x = Number(item.x);
  const y = Number(item.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0 || x > screenshot.width || y > screenshot.height) return null;
  return { x, y };
}

/** Captures the visible page through the bridge, or throws a clear unavailable message. */
export async function captureVisual(bridge: VisualBridge | null): Promise<BrowserScreenshot> {
  if (!bridge?.captureScreenshot) throw new Error(VISUAL_UNAVAILABLE);
  return validateScreenshot(await bridge.captureScreenshot());
}

/**
 * Finds a control by words in a screenshot. Returns null when the bridge has no visual locator or cannot find it;
 * throws VISUAL_UNAVAILABLE when screenshot capture itself is missing so callers can report the gap.
 */
export async function locateVisualPoint(bridge: VisualBridge | null, query: string): Promise<VisualPoint | null> {
  if (!bridge?.captureScreenshot || !bridge.locateVisual) return null;
  const screenshot = await captureVisual(bridge);
  if (screenshot.capturedAt !== undefined && Date.now() - screenshot.capturedAt > MAX_SCREENSHOT_AGE_MS) {
    throw new Error(VISUAL_STALE);
  }
  return validateVisualPoint(await bridge.locateVisual(query, screenshot), screenshot);
}

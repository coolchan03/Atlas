/**
 * Which screens work on each build. One list, so the hub, the search palette, the sensors grid and Home all hide the
 * same things. Android has almost everything. A screen missing from SUPPORT works the same on every build.
 *
 * Levels:
 * - 'full'    works as on Android.
 * - 'partial' shown: the core works, some parts need the Android app (the screen says which).
 * - 'none'    hidden from menus. Each 'none' entry carries a TODO with what is missing, to finish later.
 */
import { Platform } from 'react-native';

export type BuildTarget = 'android' | 'web' | 'windows';
export type SupportLevel = 'full' | 'partial' | 'none';

/** The Windows app is the web build inside the desktop shell, which exposes `atlasHost`. */
export function currentTarget(): BuildTarget {
  // Desktop web shims intentionally report Android for Android-first native APIs. The Electron bridge
  // identifies Windows more specifically and must take precedence over that shim value. In a plain browser,
  // the web shim also reports Android, so a real document marks the web build.
  if ((globalThis as { atlasHost?: unknown }).atlasHost) return 'windows';
  if (Platform.OS === 'web') return 'web';
  if (typeof (globalThis as { document?: unknown }).document !== 'undefined') return 'web';
  return 'android';
}

const SUPPORT: Record<string, { web: SupportLevel; windows: SupportLevel; android?: SupportLevel }> = {
  // Telegram bot runs only in the Windows desktop host.
  Telegram: { web: 'none', windows: 'full', android: 'none' },
  // The Voice Lab screen stays hidden on both. Windows clones voices from Settings > Backup > Cloned voices (voicebox server).
  // TODO(web): voice cloning needs KittenTTS / Pocket TTS, which have no WebAssembly build here yet.
  VoiceLab: { web: 'none', windows: 'none' },
  // TODO(web, windows): no magnetometer stream (the browser Magnetometer API is behind a flag; PCs have none).
  MetalDetector: { web: 'none', windows: 'none' },
  // TODO(web, windows): no step counter API in browsers or on Windows.
  Pedometer: { web: 'none', windows: 'none' },
  // TODO(windows): PCs have no compass. Web keeps it: phones in a browser report orientation (the hub checks the device).
  Compass: { web: 'partial', windows: 'none' },
  // TODO(windows): the offline emergency tools and the Atlas agent are removed from the Windows app (device feedback row 28).
  Emergency: { web: 'full', windows: 'none' },
  AtlasHub: { web: 'full', windows: 'none' },
  // TODO(web, windows): needs a barometer and a background service; neither exists outside Android.
  StormWatch: { web: 'none', windows: 'none' },
  // Web partial: GPS works where the browser gives it, but recording stops when the tab is closed.
  // Removed on Windows: a desktop is not carried on a walk.
  Trail: { web: 'partial', windows: 'none' },
  // Web partial: readings from the sensors the browser exposes. Removed on Windows: a desktop has no motion sensors.
  Sensors: { web: 'partial', windows: 'none' },
  // The microphone level works where the browser or Windows allows the microphone.
  NoiseMeter: { web: 'partial', windows: 'full' },
  // SQL is a Windows tool: the web build has no file access for SQLite, and the Android app leaves it out on purpose.
  Database: { web: 'none', windows: 'full', android: 'none' },
  // TODO(web, windows): home-screen widgets exist only on Android; the designer would only show a preview.
  CanvasWidget: { web: 'none', windows: 'none' },
  // WidgetDesigner only previews Android launcher widgets, which Windows cannot install.
  WidgetDesigner: { web: 'none', windows: 'none', android: 'none' },
  // The combined Widgets screen (maker and home-screen designer) follows the maker: Android only.
  WidgetStudio: { web: 'none', windows: 'none' },
  // TODO(web, windows): the file shims do not read or write binary (base64) files yet, which filling a PDF needs.
  PdfForms: { web: 'none', windows: 'none' },
};

export function supportLevel(screen: string, target: BuildTarget = currentTarget()): SupportLevel {
  if (target === 'android') return SUPPORT[screen]?.android ?? 'full';
  return SUPPORT[screen]?.[target] ?? 'full';
}

/** False when this build hides the screen from menus. */
export function isScreenShown(screen: string, target: BuildTarget = currentTarget()): boolean {
  return supportLevel(screen, target) !== 'none';
}

/** Drops the entries whose screen this build hides. `key` reads the screen name from an entry. */
export function shownOnly<T>(items: T[], key: (item: T) => string | undefined, target: BuildTarget = currentTarget()): T[] {
  return items.filter((item) => { const screen = key(item); return !screen || isScreenShown(screen, target); });
}

/** The badge for a model that runs on an accelerator. Only Android has an NPU, so the Windows app says GPU (device feedback row 22). */
export function acceleratorBadge(target: BuildTarget = currentTarget()): string {
  return target === 'android' ? 'NPU/GPU' : 'GPU';
}

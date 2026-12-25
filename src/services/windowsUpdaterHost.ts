/**
 * The Windows shell's update bridge, shared between the web build (which installs it at start-up) and the update card.
 * The shell knows the installed version and does the real work: check the feed, download with progress, install.
 */
interface UpdateInfo { build: number; tag: string; name: string; apkUrl: string; size: number; notes: string }
interface DesktopUpdateHost {
  version?: string;
  update?: {
    check: () => Promise<{ available?: boolean; version?: string; size?: number; notes?: string; error?: string }>;
    install: () => Promise<{ started?: boolean; restarting?: boolean; error?: string }>;
    onProgress?: (cb: (fraction: number) => void) => (() => void) | undefined;
  };
}
const host = (): DesktopUpdateHost | undefined => (globalThis as { atlasHost?: DesktopUpdateHost }).atlasHost;

const info = (name: string, tag: string, extra: { size?: number; notes?: string } = {}): UpdateInfo => ({
  build: 0, tag, name, apkUrl: '', size: extra.size ?? 0, notes: extra.notes ?? '',
});

export const desktopUpdater = {
  async check() {
    const r = await host()?.update?.check();
    if (r?.error) throw new Error(`Could not check for updates: ${r.error}`);
    return { current: null, update: r?.available ? info(`Atlantis ${r.version ?? 'update'}`, String(r.version ?? ''), { size: r.size, notes: r.notes }) : null };
  },
  async install(_u: UpdateInfo, onProgress: (f: number) => void) {
    onProgress(0);
    // The shell sends real download progress while it fetches and installs the update.
    const off = host()?.update?.onProgress?.((f: number) => onProgress(f));
    try {
      const r = await host()?.update?.install();
      if (r?.error) throw new Error(`The update could not be installed: ${r.error}`);
      return 'started' as const;
    } finally { off?.(); }
  },
};

/** Uses the Windows shell's updater when this build runs inside it. Returns false in a plain browser. */
export function installDesktopUpdater(): boolean {
  const h = host();
  if (!h?.update) return false;
  // The shell knows the installed app version; the web shim reads it for About and the update card.
  if (h.version) (globalThis as { __ATLAS_VERSION__?: string }).__ATLAS_VERSION__ = String(h.version);
  (globalThis as { __ATLAS_UPDATER__?: typeof desktopUpdater }).__ATLAS_UPDATER__ = desktopUpdater;
  return true;
}

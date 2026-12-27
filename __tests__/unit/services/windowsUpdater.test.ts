/** The Windows app's self-updater wiring: the shell supplies the installed version and the update host is used instead of the Android package check. */
import { installDesktopUpdater, desktopUpdater } from '../../../src/services/windowsUpdaterHost';

type Host = {
  version?: string;
  update?: {
    check: jest.Mock;
    install: jest.Mock;
    onProgress?: jest.Mock;
  };
};

const g = globalThis as { atlasHost?: unknown; __ATLAS_UPDATER__?: unknown; __ATLAS_VERSION__?: unknown };

function withHost(host: Host | undefined, fn: () => Promise<void> | void) {
  const old = { host: g.atlasHost, updater: g.__ATLAS_UPDATER__, version: g.__ATLAS_VERSION__ };
  if (host) g.atlasHost = host; else delete g.atlasHost;
  delete g.__ATLAS_UPDATER__;
  delete g.__ATLAS_VERSION__;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (old.host === undefined) delete g.atlasHost; else g.atlasHost = old.host;
      if (old.updater === undefined) delete g.__ATLAS_UPDATER__; else g.__ATLAS_UPDATER__ = old.updater;
      if (old.version === undefined) delete g.__ATLAS_VERSION__; else g.__ATLAS_VERSION__ = old.version;
    });
}

describe('Windows updater bridge', () => {
  it('uses the Windows host update feed and takes the installed version from the shell', () =>
    withHost({
      version: '0.0.286',
      update: { check: jest.fn(async () => ({ available: false })), install: jest.fn(), onProgress: jest.fn(() => () => undefined) },
    }, async () => {
      expect(installDesktopUpdater()).toBe(true);
      expect(g.__ATLAS_VERSION__).toBe('0.0.286');
      expect(g.__ATLAS_UPDATER__).toBe(desktopUpdater);
      expect(await desktopUpdater.check()).toEqual({ current: null, update: null });
    }));

  it('reports the Windows update name and passes real download progress through on install', () =>
    withHost({
      version: '0.0.286',
      update: {
        check: jest.fn(async () => ({ available: true, version: '0.0.287', size: 236_000_000, notes: 'Fixes' })),
        install: jest.fn(async () => ({ started: true, restarting: true })),
        onProgress: jest.fn((cb: (f: number) => void) => { cb(0.5); return () => undefined; }),
      },
    }, async () => {
      installDesktopUpdater();
      const r = await desktopUpdater.check();
      expect(r.update).toMatchObject({ name: 'Atlantis 0.0.287', tag: '0.0.287', size: 236_000_000, notes: 'Fixes' });
      const seen: number[] = [];
      expect(await desktopUpdater.install(r.update!, (f) => seen.push(f))).toBe('started');
      expect(seen).toEqual([0, 0.5]);
    }));

  it('turns an install error from the shell into a readable failure', () =>
    withHost({
      version: '0.0.286',
      update: {
        check: jest.fn(async () => ({ available: true, version: '0.0.287' })),
        install: jest.fn(async () => ({ error: 'checksum mismatch' })),
        onProgress: jest.fn(() => () => undefined),
      },
    }, async () => {
      installDesktopUpdater();
      await expect(desktopUpdater.install({ build: 0, tag: '', name: '', apkUrl: '', size: 0, notes: '' }, () => undefined))
        .rejects.toThrow('The update could not be installed: checksum mismatch');
    }));

  it('does not install a Windows updater in a plain browser', () =>
    withHost(undefined, () => {
      expect(installDesktopUpdater()).toBe(false);
      expect(g.__ATLAS_UPDATER__).toBeUndefined();
      expect(g.__ATLAS_VERSION__).toBeUndefined();
    }));

  it('reports a failed check as a readable error', () =>
    withHost({
      update: { check: jest.fn(async () => ({ available: false, error: 'GitHub answered 403.' })), install: jest.fn() },
    }, async () => {
      installDesktopUpdater();
      await expect(desktopUpdater.check()).rejects.toThrow('Could not check for updates: GitHub answered 403.');
    }));
});

export {};

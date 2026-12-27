import { logIgnored } from '../utils/logIgnored';
/**
 * Knowing about a newer Atlas, and installing it from inside the app. A published build is a GitHub release tagged
 * "atlas-<build number>" holding the APK, and the build number is also shown in the app's version ("0.0.148 (build 144)"), so
 * "newer" means a higher build number. Android asks the person to confirm the install (and to allow installs from Atlas once).
 */
import { NativeModules, Platform } from 'react-native';
import { ATLAS_REPO } from '../constants';
import { installDesktopUpdater } from './windowsUpdaterHost';

export interface UpdateInfo { build: number; tag: string; name: string; apkUrl: string; size: number; notes: string }

/** The build number in a version name like "0.0.148 (build 144)", or null when the app was not built by the release workflow. */
export function buildFromVersion(version: string | undefined): number | null {
  const m = /\(build (\d+)\)/i.exec(version ?? '');
  return m ? Number(m[1]) : null;
}

export const buildFromTag = (tag: string | undefined): number | null => {
  const m = /^atlas-(\d+)$/.exec(tag ?? '');
  return m ? Number(m[1]) : null;
};

/** The update a release offers, or null when it is not newer, has no APK, or is not an Atlantis build. */
/** The release text without the install blurb, so "What is new" shows only what changed. */
const whatIsNew = (body: unknown): string => String(body ?? '').replace(/^Install this APK[^\n]*\n?/i, '').trim();

/**
 * The APK for this phone's CPU type. Accept both legacy Atlas and current Atlantis asset names during the branding transition.
 * A release holds one APK per CPU type: the 64-bit ARM build is Atlantis-<build>.apk, the others carry their CPU type in the name.
 * The first CPU type the phone runs that has a build wins, and a
 * build for any other CPU type is never picked: installing it would fail or run the wrong code.
 */
export function apkForAbis(assets: any[], abis: string[]): any | null {
  for (const abi of abis) {
    const name = abi === 'arm64-v8a' ? /^(?:Atlas|Atlantis)-\d+(-arm64-v8a)?\.apk$/i : new RegExp(`^(?:Atlas|Atlantis)-\\d+-${abi}\\.apk$`, 'i');
    const apk = assets.find((a: any) => name.test(a?.name ?? '') && a?.browser_download_url);
    if (apk) return apk;
  }
  return null;
}

/** The update a release offers for this phone's CPU types, or null when it is not newer, has no APK for this CPU, or is not an Atlantis build. */
export function updateFromRelease(release: any, currentBuild: number | null, abis: string[]): UpdateInfo | null {
  const build = buildFromTag(release?.tag_name);
  if (build === null || currentBuild === null || build <= currentBuild || release?.draft || release?.prerelease) return null;
  const apk = apkForAbis(release.assets ?? [], abis);
  if (!apk) return null;
  return { build, tag: release.tag_name, name: release.name || `Atlantis build ${build}`, apkUrl: apk.browser_download_url, size: Number(apk.size) || 0, notes: whatIsNew(release.body) };
}

export function installedBuild(): number | null {
  try { return buildFromVersion(require('../utils/appVersion').appVersionLabel()); } catch { return null; }
}

export interface UpdateCheck { current: number | null; update: UpdateInfo | null }

/** The web and Windows builds set this: they update themselves (service worker / the Windows installer), never with an Android package. */
interface PlatformUpdater { check(): Promise<UpdateCheck>; install(update: UpdateInfo, onProgress: (fraction: number) => void): Promise<'started' | 'needs-permission'> }
const platformUpdater = (): PlatformUpdater | undefined => {
  const g = globalThis as { __ATLAS_UPDATER__?: PlatformUpdater };
  // Inside the Windows shell the updater is always ready, even before the web start-up code runs.
  if (!g.__ATLAS_UPDATER__) installDesktopUpdater();
  return g.__ATLAS_UPDATER__;
};

/** True on builds that update themselves (the web app and the Windows app). */
export const platformUpdateAvailable = (): boolean => !!platformUpdater();

/** The CPU types this phone runs apps for, most preferred first. Empty when the device cannot say, so no APK is offered. */
export async function deviceAbis(): Promise<string[]> {
  try {
    const list = await (NativeModules.AtlasDevice as { supportedAbis?: () => Promise<string[]> } | undefined)?.supportedAbis?.();
    return Array.isArray(list) ? list : [];
  } catch (skippedError) { logIgnored('appUpdate.ts deviceAbis')(skippedError); return []; }
}

const checkCancelled = (signal?: AbortSignal): boolean => signal?.aborted === true;
const UPDATE_CANCELLED = 'Update check cancelled.';

/** Asks GitHub for the latest published build. Throws with a readable message when it cannot be reached. */
export async function checkForUpdate(signal?: AbortSignal): Promise<UpdateCheck> {
  const own = platformUpdater();
  if (own) return own.check();
  if (checkCancelled(signal)) throw new Error(UPDATE_CANCELLED);
  const current = installedBuild();
  // A build with no release number can never match a release, so there is nothing to ask GitHub for.
  if (current === null) return { current: null, update: null };
  const r = await fetch(`https://api.github.com/repos/${ATLAS_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, ...(signal ? { signal } : {}) });
  if (checkCancelled(signal)) throw new Error(UPDATE_CANCELLED);
  if (r.status === 404) return { current, update: null };
  if (!r.ok) throw new Error(`GitHub answered HTTP ${r.status}`);
  const release = await r.json();
  if (checkCancelled(signal)) throw new Error(UPDATE_CANCELLED);
  const abis = await deviceAbis();
  if (checkCancelled(signal)) throw new Error(UPDATE_CANCELLED);
  return { current, update: updateFromRelease(release, current, abis) };
}

/** Downloads the APK into the cache and starts Android's installer. Resolves 'started', or 'needs-permission' when Android first needs the install setting turned on. */
export class UpdateCancelled extends Error { constructor() { super('Download cancelled.'); } }

/** `onCancel` is given a function that stops the download (the promise then rejects with UpdateCancelled). */
export async function downloadAndInstall(update: UpdateInfo, onProgress: (fraction: number) => void, onCancel?: (cancel: () => void) => void): Promise<'started' | 'needs-permission'> {
  const own = platformUpdater();
  if (own) return own.install(update, onProgress);
  if (Platform.OS !== 'android' || !NativeModules.AtlasDevice?.installApk) throw new Error('Updating from the app works on Android only.');
  const RNFS = require('react-native-fs');
  const dir = `${RNFS.CachesDirectoryPath}/updates`;
  await RNFS.mkdir(dir);
  const file = `${dir}/Atlas-${update.build}.apk`;
  await RNFS.unlink(file).catch(() => undefined);
  let cancelled = false;
  const { jobId, promise } = RNFS.downloadFile({
    fromUrl: update.apkUrl, toFile: file, progressInterval: 500,
    progress: (p: any) => onProgress(Math.min(1, p.bytesWritten / Math.max(1, p.contentLength || update.size))),
  });
  onCancel?.(() => { cancelled = true; RNFS.stopDownload(jobId); });
  let res: any;
  try { res = await promise; } catch (e) { throw cancelled ? new UpdateCancelled() : e; }
  if (cancelled) throw new UpdateCancelled();
  if (res.statusCode && res.statusCode >= 400) throw new Error(`Download failed (HTTP ${res.statusCode})`);
  const size = Number((await RNFS.stat(file)).size);
  if (update.size && size < update.size * 0.99) throw new Error('The download was cut short. Try again on a steadier connection.');
  return NativeModules.AtlasDevice.installApk(file);
}

const LAST_KEY = 'atlas-update-last-check';
const SKIP_KEY = 'atlas-update-skipped-build';
const EVERY_MS = 20 * 60 * 60 * 1000;

/**
 * Once a day when the app opens, asks if a newer build is published and, if so, says so once (with "Skip this version").
 * Off when the person turned it off in Settings > App updates, in off-grid mode, or on a build that does not know its number.
 * @public Reached by name through require() (tests, other modules): the export is used.
 */
export async function announceUpdateOnce(): Promise<void> {
  try {
    const { useAppStore } = require('../stores');
    if ((useAppStore.getState().settings as any).checkUpdates === false) return;
    if (require('../atlasTools/offGrid').offGridOn()) return;
    if (Platform.OS !== 'android' || installedBuild() === null) return;
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    const last = Number(await AsyncStorage.getItem(LAST_KEY)) || 0;
    if (Date.now() - last < EVERY_MS) return;
    await AsyncStorage.setItem(LAST_KEY, String(Date.now()));
    const { update } = await checkForUpdate();
    if (!update || (await AsyncStorage.getItem(SKIP_KEY)) === String(update.build)) return;
    const { Alert } = require('react-native');
    Alert.alert('A newer Atlantis is ready', `${update.name} is published. Install it from Settings > App updates.`, [
      { text: 'Later', style: 'cancel' },
      { text: 'Skip this version', onPress: () => { void AsyncStorage.setItem(SKIP_KEY, String(update.build)); } },
      { text: 'Open', onPress: () => { try { require('../utils/navigationRef').navigationRef.navigate('Main', { screen: 'SettingsTab' }); } catch (skippedError) { /* not ready */ logIgnored('appUpdate.ts line 100')(skippedError); } } },
    ]);
  } catch (skippedError) { /* offline or GitHub unreachable: say nothing */ logIgnored('appUpdate.ts line 102')(skippedError); }
}

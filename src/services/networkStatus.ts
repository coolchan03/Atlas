/**
 * Whether the device has a network connection. The browser and the Windows app report it directly (navigator.onLine plus
 * the online/offline events). Android reports the active network, whether Wi-Fi or mobile data. Where neither is
 * available the watch checks the device's Wi-Fi address while the app is in front. A local model still works with no internet; the banner only warns that web
 * tools and remote models need a connection. Pure helpers are exported so the rules are tested without a device.
 */
import { AppState, NativeModules } from 'react-native';
import { getIpAddress } from 'react-native-device-info';
import { create } from 'zustand';
import { notifyAvailabilityChanged } from '../platform/availabilityEvents';

export const useNetworkStatus = create<{ offline: boolean }>(() => ({ offline: false }));

/** True when the address shows no usable network (none, loopback or the "no address" value). */
export function ipLooksOffline(ip: string | null | undefined): boolean {
  const value = (ip ?? '').trim();
  return !value || value === '0.0.0.0' || value === '::' || value === '::1' || value === '127.0.0.1';
}

/** The browser's own online flag, or null when this platform does not provide one (native Android/iOS). */
export function browserOnLine(): boolean | null {
  const nav = (globalThis as { navigator?: { onLine?: unknown } }).navigator;
  return typeof nav?.onLine === 'boolean' ? nav.onLine : null;
}

/** Android's own answer for the active network (mobile data included), or null when it cannot say. */
async function androidOnline(): Promise<boolean | null> {
  const device = (NativeModules as { AtlasDevice?: { agentEnvironment?: () => Promise<string> } }).AtlasDevice;
  if (!device?.agentEnvironment) return null;
  try {
    const online = (JSON.parse(await device.agentEnvironment()) as { online?: unknown }).online;
    return typeof online === 'boolean' ? online : null;
  } catch {
    return null;
  }
}

/** Reads the current connection state once and saves it. A failed read keeps the previous state. */
export async function refreshNetworkStatus(): Promise<void> {
  const web = browserOnLine();
  if (web !== null) {
    useNetworkStatus.setState({ offline: !web });
    return;
  }
  const android = await androidOnline();
  if (android !== null) {
    useNetworkStatus.setState({ offline: !android });
    return;
  }
  try {
    // A missing Wi-Fi address also means mobile data, so this is only the last resort.
    useNetworkStatus.setState({ offline: ipLooksOffline(await getIpAddress()) });
  } catch {
    // Keep the last known state when the address cannot be read.
  }
}

export const NETWORK_POLL_MS = 15000;
let watchers = 0;
let stopWatch: (() => void) | null = null;

/** Starts watching the connection while at least one component needs it; returns the stop function for that component. */
export function startNetworkWatch(): () => void {
  watchers += 1;
  if (watchers === 1) {
    const cleanups: Array<() => void> = [];
    void refreshNetworkStatus();
    const web = browserOnLine();
    const target = globalThis as { addEventListener?: (type: string, fn: () => void) => void; removeEventListener?: (type: string, fn: () => void) => void };
    if (web !== null) {
      if (typeof target.addEventListener === 'function') {
        target.addEventListener('offline', refreshNetworkStatus);
        target.addEventListener('online', refreshNetworkStatus);
        cleanups.push(() => {
          target.removeEventListener?.('offline', refreshNetworkStatus);
          target.removeEventListener?.('online', refreshNetworkStatus);
        });
      }
    } else {
      const timer = setInterval(() => { void refreshNetworkStatus(); }, NETWORK_POLL_MS);
      cleanups.push(() => clearInterval(timer));
      const appState = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshNetworkStatus(); });
      cleanups.push(() => appState.remove());
    }
    stopWatch = () => { cleanups.forEach((off) => off()); };
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    watchers = Math.max(0, watchers - 1);
    if (watchers === 0 && stopWatch) { stopWatch(); stopWatch = null; }
  };
}

// Offline/online changes refresh mounted action gates that require the network.
useNetworkStatus.subscribe((state, previous) => {
  if (state.offline !== previous.offline) notifyAvailabilityChanged();
});

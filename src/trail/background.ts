import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {askLocationPermission} from '../atlasMaps/maps';
import type {TrailPoint} from './geometry';

export type TrailSnapshot = {id: string; startedAt: number; endedAt?: number; points: TrailPoint[]};
type NativeTrail = {start(id: string): Promise<boolean>; snapshot(): Promise<string | null>; stop(): Promise<string | null>; clear(id: string): Promise<boolean>};
const native = (): NativeTrail | undefined => Platform.OS === 'android' ? NativeModules.AtlasTrail : undefined;
export const backgroundTrailAvailable = () => !!native()?.start;

function parseTrail(raw: string | null): TrailSnapshot | null {
  if (!raw) return null;
  try { return JSON.parse(raw) as TrailSnapshot; } catch { return null; }
}

export function decodeTrail(raw: string | null): TrailSnapshot | null {
  const s = parseTrail(raw);
  if (!s || typeof s.id !== 'string' || !Number.isFinite(s.startedAt) || !Array.isArray(s.points) || s.points.length > 4000 ||
    (s.endedAt !== undefined && (!Number.isFinite(s.endedAt) || s.endedAt < s.startedAt))) return null;
  let last = s.startedAt - 1;
  for (const p of s.points) {
    if (!p || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 || !Number.isFinite(p.lon) || Math.abs(p.lon) > 180 ||
      !Number.isFinite(p.t) || p.t <= last || (p.alt !== undefined && !Number.isFinite(p.alt))) return null;
    last = p.t;
  }
  return s;
}
export async function startBackgroundTrail(id: string): Promise<void> {
  const bridge = native();
  if (!bridge || !(await askLocationPermission())) throw new Error('Allow precise location access before recording.');
  if (Number(Platform.Version) >= 33) {
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!await PermissionsAndroid.check(permission) && await PermissionsAndroid.request(permission) !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Enable notifications so you can stop GPS recording from the notification shade.');
    }
  }
  await bridge.start(id);
}
export async function readBackgroundTrail(): Promise<TrailSnapshot | null> {
  return decodeTrail(await native()?.snapshot() ?? null);
}
export async function stopBackgroundTrail(): Promise<TrailSnapshot | null> {
  return decodeTrail(await native()?.stop() ?? null);
}
export async function clearBackgroundTrail(id: string): Promise<void> { await native()?.clear(id); }

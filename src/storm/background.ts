import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {usePressureLog} from '../atlasTools/pressureLog';
import type {PressureSample} from '../atlasTools/pressureTrend';

type StormBridge = {start(): Promise<boolean>; stop(): Promise<boolean>; snapshot(): Promise<string>; clear(): Promise<boolean>};
const native = (): StormBridge | undefined => Platform.OS === 'android' ? NativeModules.AtlasStorm : undefined;
export const backgroundStormAvailable = () => !!native()?.start;
export async function refreshStormHistory(): Promise<boolean> {
  const raw = await native()?.snapshot();
  if (!raw) return false;
  let s: {running: boolean; samples: PressureSample[]};
  try { s = JSON.parse(raw); } catch { return false; }
  if (!s || typeof s !== 'object') return false;
  if (Array.isArray(s.samples)) usePressureLog.getState().merge(s.samples);
  return s.running === true;
}
export async function toggleStormMonitoring(on: boolean): Promise<void> {
  const bridge = native();
  if (!bridge) throw new Error('Background monitoring is unavailable.');
  if (on) {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const p = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (await PermissionsAndroid.request(p) !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Allow notifications to receive pressure alerts.');
    }
    await bridge.start();
  } else await bridge.stop();
}
export async function clearStormHistory(): Promise<void> {
  await native()?.clear();
  usePressureLog.getState().clear();
}

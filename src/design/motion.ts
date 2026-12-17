/**
 * Reduced motion: the person's choice in Appearance wins; "system" follows the device's reduce-motion setting
 * (reanimated reads it on Android, iOS and the web). Components animate through motionFor(), which turns every
 * duration into 0 when motion is reduced.
 */
import { useReducedMotion as useSystemReducedMotion } from 'react-native-reanimated';
import { useAppStore } from '../stores/appStore';
import type { MotionPref } from '../theme/appearance';
import { motionFor, type MotionSpeed } from './tokens';

export const isMotionReduced = (pref: MotionPref | undefined, system: boolean): boolean =>
  pref === 'reduced' ? true : pref === 'full' ? false : system;

export function useMotionReduced(): boolean {
  const system = useSystemReducedMotion();
  const pref = useAppStore((s) => s.settings?.appearance?.motion);
  return isMotionReduced(pref, system);
}

/** Duration to use for an animation of this speed, 0 when motion is reduced. */
export function useMotionDuration(speed: MotionSpeed): number {
  return motionFor(speed, useMotionReduced());
}

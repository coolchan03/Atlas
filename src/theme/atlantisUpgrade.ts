/**
 * Once, on the upgrade to Atlantis, everyone moves to the new Atlantis look and layout, even people who had picked or made
 * their own look (Alex's decision). What they had is kept as their previous look, and Appearance offers it back with one tap.
 * Text size and motion are left alone: they are accessibility choices, not a look.
 */
import type { Appearance } from './appearance';
import type { NavBarSetting } from '../utils/navBar';

export interface PreviousLook {
  appearance?: Appearance;
  navBar?: NavBarSetting;
  /** When the upgrade moved them off it (ms). */
  movedAt: number;
}

interface LookSettings {
  appearance?: Appearance;
  navBar?: NavBarSetting;
  atlantisLookApplied?: boolean;
  lookBeforeAtlantis?: PreviousLook;
}

/** The accessibility parts of an appearance that the move keeps. */
function keptForAccess(a?: Appearance): Appearance | undefined {
  if (!a) return undefined;
  const kept: Appearance = {};
  if (a.textSize) kept.textSize = a.textSize;
  if (a.motion) kept.motion = a.motion;
  return Object.keys(kept).length ? kept : undefined;
}

const hasLook = (s: LookSettings): boolean => {
  const a = s.appearance ?? {};
  return Object.keys(a).some((k) => k !== 'textSize' && k !== 'motion') || !!s.navBar;
};

/**
 * Applied to saved settings from an older version. `saved` is what was on disk (it decides whether the move already ran);
 * fresh installs never get here with a look, and carry the flag from the defaults.
 */
export function moveToAtlantisLook<T extends LookSettings>(saved: LookSettings | undefined, merged: T, now = Date.now()): T {
  if (!saved || saved.atlantisLookApplied) return merged;
  const out: T = { ...merged, atlantisLookApplied: true, appearance: keptForAccess(merged.appearance), navBar: undefined };
  if (hasLook(merged)) out.lookBeforeAtlantis = { appearance: merged.appearance, navBar: merged.navBar, movedAt: now };
  return out;
}

/** The settings change that puts the previous look back, keeping today's text size and motion choices. */
export function previousLookSettings(current: LookSettings): Partial<LookSettings> | null {
  const prev = current.lookBeforeAtlantis;
  if (!prev) return null;
  const access = keptForAccess(current.appearance) ?? {};
  return { appearance: { ...(prev.appearance ?? {}), ...access }, navBar: prev.navBar };
}

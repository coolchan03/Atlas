/** Theme and Shelly polish: per-property reset, decoration toggle, compact density, mascot modes, activity click, reduced motion. */
import type { Appearance, MotionPref } from './appearance';

export type MascotMode = 'full' | 'minimal' | 'hidden';
export interface PolishDefaults { palette: string; accent: string; font: string; textSize: string; density: string; cornerRadius: number; mascotMode: MascotMode; decorationEnabled: boolean }

export function resetAppearanceProperty(appearance: Appearance, key: keyof Appearance, defaults: Partial<Appearance> = {}): Appearance {
  const next = { ...appearance };
  const resetValue = (defaults as Record<string, unknown>)[key as string];
  if (resetValue !== undefined) (next as Record<string, unknown>)[key as string] = resetValue;
  else delete (next as Record<string, unknown>)[key as string];
  return next;
}

/** Decoration is independent of layout and theme. Explicit setting wins; otherwise effects setting is respected. */
export function decorationEnabled(appearance: Appearance & { decorationEnabled?: boolean }): boolean {
  if (appearance.decorationEnabled === false) return false;
  if (appearance.decorationEnabled === true) return true;
  return appearance.effects !== false;
}

export function mascotModeFor(appearance: Appearance & { mascotMode?: MascotMode }): MascotMode {
  if (appearance.mascotMode === 'full' || appearance.mascotMode === 'minimal' || appearance.mascotMode === 'hidden') return appearance.mascotMode;
  if (appearance.mascotVisible === false) return 'minimal';
  return appearance.characterArtMode === 'minimal' ? 'minimal' : 'full';
}

export function compactDensity(appearance: Appearance): boolean {
  return appearance.density === 'compact' || appearance.layoutMode === 'compact';
}

export function shellyActivityClick(activity: { label?: string; status?: 'idle' | 'running' | 'paused'; conversationId?: string }): { label: string; route: 'Chat' | null; conversationId?: string } {
  const label = activity.label?.trim() || (activity.status === 'running' ? 'Working now' : activity.status === 'paused' ? 'Paused' : 'Nothing running now');
  return { label, route: activity.conversationId ? 'Chat' : null, ...(activity.conversationId ? { conversationId: activity.conversationId } : {}) };
}

export function motionDurationFor(pref: MotionPref | undefined, systemReduced: boolean, fullMs: number): number {
  const reduced = pref === 'reduced' || (pref !== 'full' && systemReduced);
  return reduced ? 0 : Math.max(0, fullMs);
}

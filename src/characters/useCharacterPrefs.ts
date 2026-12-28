/** Reads the person's character art choices from Appearance with safe defaults. */
import { useAppStore } from '../stores/appStore';
import type { Appearance } from '../theme/appearance';
import type { CharacterArtMode } from './types';
import { mascotModeFor, type MascotMode } from '../theme/polish';

export interface CharacterPrefs {
  mode: CharacterArtMode;
  mascotVisible: boolean;
  mascotMode: MascotMode;
  motionEnabled: boolean;
}

export function characterPrefsFromAppearance(appearance?: Partial<Appearance> | null): CharacterPrefs {
  const mode = appearance?.characterArtMode;
  const mascotMode = mascotModeFor((appearance ?? {}) as Appearance);
  return {
    mode: mode === 'full' || mode === 'minimal' ? mode : (mascotMode === 'minimal' || mascotMode === 'hidden' ? 'minimal' : 'standard'),
    mascotVisible: mascotMode === 'full',
    mascotMode,
    motionEnabled: appearance?.characterMotion !== false,
  };
}

export function useCharacterPrefs(): CharacterPrefs {
  const appearance = useAppStore((state) => state.settings?.appearance);
  return characterPrefsFromAppearance(appearance);
}

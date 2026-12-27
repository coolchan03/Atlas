/** Reads the person's character art choices from Appearance with safe defaults. */
import { useAppStore } from '../stores/appStore';
import type { Appearance } from '../theme/appearance';
import type { CharacterArtMode } from './types';

export interface CharacterPrefs {
  mode: CharacterArtMode;
  mascotVisible: boolean;
  motionEnabled: boolean;
}

export function characterPrefsFromAppearance(appearance?: Partial<Appearance> | null): CharacterPrefs {
  const mode = appearance?.characterArtMode;
  return {
    mode: mode === 'full' || mode === 'minimal' ? mode : 'standard',
    mascotVisible: appearance?.mascotVisible !== false,
    motionEnabled: appearance?.characterMotion !== false,
  };
}

export function useCharacterPrefs(): CharacterPrefs {
  const appearance = useAppStore((state) => state.settings?.appearance);
  return characterPrefsFromAppearance(appearance);
}

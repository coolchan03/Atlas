/** Shared shapes for character art. Pure types, so the manifest and screens do not import each other. */
import type { ImageSourcePropType } from 'react-native';
import type { ShellyVariant } from './shellyVariants';
import type { ShellyStateId } from '../design/shellyStates';
import type { CharacterArtMode } from '../theme/appearance';

export type { CharacterArtMode };
export type CharacterRole = 'shelly' | 'work-agent' | 'specialist' | 'pal' | 'atlas' | 'fallback';
export type CharacterSizeClass = 'tiny' | 'card' | 'hero';
export type CharacterThemeSuitability = 'all' | 'light' | 'dark';
export type CharacterAnimationSupport = 'none' | 'state-fade' | 'future';

export interface CharacterArtAsset {
  id: string;
  characterId: string;
  role: CharacterRole;
  /** The main state this picture supports, or null when it is a role-only variant. */
  state: ShellyStateId | null;
  variant: ShellyVariant;
  sizeClass: CharacterSizeClass;
  themeSuitability: CharacterThemeSuitability;
  animationSupport: CharacterAnimationSupport;
  accessibilityLabel: string;
  fallbackId?: string;
  source: ImageSourcePropType;
}

export interface CharacterStateAsset {
  id: ShellyStateId;
  characterId: string;
  role: CharacterRole;
  state: ShellyStateId;
  variant: ShellyVariant;
  label: string;
  workingAttire: boolean;
  accessibilityLabel: string;
  fallbackId: string;
  assetIds: Record<CharacterSizeClass, string>;
}

export interface CharacterManifest {
  assets: CharacterArtAsset[];
  states: CharacterStateAsset[];
}

export interface CharacterResolveInput {
  assetId?: string;
  characterId?: string;
  role?: CharacterRole;
  state?: ShellyStateId;
  variant?: ShellyVariant;
  requestedSize?: number;
  sizeClass?: CharacterSizeClass;
  mode?: CharacterArtMode;
  mascotVisible?: boolean;
  theme?: 'light' | 'dark';
}

export interface ResolvedCharacterArt {
  assetId: string;
  characterId: string;
  role: CharacterRole;
  state: ShellyStateId | null;
  variant: ShellyVariant;
  sizeClass: CharacterSizeClass;
  source: ImageSourcePropType;
  scale: number;
  accessibilityLabel: string;
  usedFallback: boolean;
}

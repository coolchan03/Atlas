/**
 * One canonical registry for character art (blueprint T01). The manifest maps every Shelly picture and size to one
 * stable id, and maps the 18 states to their picture, label and fallback. Screens use the resolver, not raw files.
 */
import { SHELLY_NAME, SHELLY_VARIANTS, type ShellyVariant } from './shellyVariants';
import { SHELLY_VARIANT_SOURCES } from './shellyAssets';
import type {
  CharacterArtAsset,
  CharacterManifest,
  CharacterSizeClass,
  CharacterStateAsset,
} from './types';
import { SHELLY_STATE_IDS, SHELLY_STATE_META, type ShellyStateId } from '../design/shellyStates';

export const CHARACTER_SIZE_CLASSES: CharacterSizeClass[] = ['tiny', 'card', 'hero'];

/** The main state each picture supports. `approved` is a role-only picture that no state claims alone. */
const MAIN_STATE: Record<ShellyVariant, ShellyStateId | null> = {
  mascot: 'idle',
  research: 'reading',
  coding: 'coding',
  learning: 'learning',
  planning: 'thinking',
  celebrate: 'done',
  review: 'syncing',
  writing: 'writing',
  alert: 'error',
  warning: 'approval',
  urgent: 'warning',
  approved: null,
  settings: 'settings',
  desk: 'working',
  sleeping: 'paused',
  joyful: 'voice',
  offline: 'offline',
};

const assetId = (variant: ShellyVariant, sizeClass: CharacterSizeClass): string =>
  `shelly.${variant}.${sizeClass}`;

const VARIANT_ASSETS: CharacterArtAsset[] = SHELLY_VARIANTS.flatMap((variant) =>
  CHARACTER_SIZE_CLASSES.map((sizeClass) => ({
    id: assetId(variant, sizeClass),
    characterId: 'shelly',
    role: 'shelly' as const,
    state: MAIN_STATE[variant],
    variant,
    sizeClass,
    themeSuitability: 'all' as const,
    animationSupport: 'state-fade' as const,
    accessibilityLabel: SHELLY_NAME,
    ...(variant === 'mascot' ? {} : { fallbackId: assetId('mascot', sizeClass) }),
    source: SHELLY_VARIANT_SOURCES[variant][sizeClass],
  })),
);

const STATE_ASSETS: CharacterStateAsset[] = SHELLY_STATE_IDS.map((id) => {
  const meta = SHELLY_STATE_META[id];
  return {
    id,
    characterId: 'shelly',
    role: 'shelly' as const,
    state: id,
    variant: meta.variant,
    label: meta.label,
    workingAttire: meta.workingAttire,
    accessibilityLabel: `${SHELLY_NAME}: ${meta.label}`,
    fallbackId: assetId('mascot', 'card'),
    assetIds: {
      tiny: assetId(meta.variant, 'tiny'),
      card: assetId(meta.variant, 'card'),
      hero: assetId(meta.variant, 'hero'),
    },
  };
});

export const CHARACTER_MANIFEST: CharacterManifest = {
  assets: VARIANT_ASSETS,
  states: STATE_ASSETS,
};

/** Finds one asset by its stable id. */
export function findCharacterAsset(id: string | undefined): CharacterArtAsset | undefined {
  if (!id) return undefined;
  return CHARACTER_MANIFEST.assets.find((asset) => asset.id === id);
}

/** Finds the state record for one of the 18 Shelly states. */
export function findCharacterState(state: ShellyStateId): CharacterStateAsset | undefined {
  return CHARACTER_MANIFEST.states.find((entry) => entry.state === state);
}

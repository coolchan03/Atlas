export { SHELLY_NAME, SHELLY_VARIANTS, type ShellyVariant } from './shellyVariants';
export { CHARACTER_MANIFEST, CHARACTER_SIZE_CLASSES, findCharacterAsset, findCharacterState } from './manifest';
export { SHELLY_STATE_IDS, SHELLY_STATE_META, type ShellyStateId, type ShellyStateMeta } from '../design/shellyStates';
export { SHELLY_VARIANT_SOURCES } from './shellyAssets';
export { WORKING_ART_VARIANTS, resolveCharacterArt, resolveShellyArt, sizeClassFor } from './resolveCharacter';
export { characterPrefsFromAppearance, useCharacterPrefs, type CharacterPrefs } from './useCharacterPrefs';
export {
  CHARACTER_DEBOUNCE_MS, CHARACTER_EVENT_PRIORITY, CHARACTER_EVENT_STATE, characterEventFromRun, directCharacter,
  highestPriorityCharacterEvent, useCharacterDirector,
  type CharacterDecision, type CharacterDirectorOptions, type CharacterEvent,
} from './characterDirector';
export type {
  CharacterAnimationSupport,
  CharacterArtAsset,
  CharacterArtMode,
  CharacterManifest,
  CharacterResolveInput,
  CharacterRole,
  CharacterSizeClass,
  CharacterStateAsset,
  CharacterThemeSuitability,
  ResolvedCharacterArt,
} from './types';

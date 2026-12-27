/** Resolves one character picture from state, variant, size and appearance (blueprint T02/T03). Pure. */
import { CHARACTER_MANIFEST, findCharacterAsset } from './manifest';
import { SHELLY_STATE_IDS, SHELLY_STATE_META, type ShellyStateId } from '../design/shellyStates';
import type { ShellyVariant } from './shellyVariants';
import type {
  CharacterArtAsset,
  CharacterArtMode,
  CharacterResolveInput,
  CharacterSizeClass,
  ResolvedCharacterArt,
} from './types';

/** Pictures that show Shelly at work in working attire. */
export const WORKING_ART_VARIANTS: ReadonlySet<ShellyVariant> = new Set(
  SHELLY_STATE_IDS.filter((id) => SHELLY_STATE_META[id].workingAttire).map((id) => SHELLY_STATE_META[id].variant),
);

/** Chooses the asset size class from an explicit class or the requested display size. */
export function sizeClassFor(requestedSize?: number, explicit?: CharacterSizeClass): CharacterSizeClass {
  if (explicit) return explicit;
  if (typeof requestedSize !== 'number') return 'card';
  if (requestedSize <= 48) return 'tiny';
  if (requestedSize <= 160) return 'card';
  return 'hero';
}

function variantAsset(variant: ShellyVariant, sizeClass: CharacterSizeClass): CharacterArtAsset | undefined {
  return CHARACTER_MANIFEST.assets.find(
    (asset) => asset.characterId === 'shelly' && asset.variant === variant && asset.sizeClass === sizeClass,
  );
}

function fallbackAsset(sizeClass: CharacterSizeClass): CharacterArtAsset {
  return variantAsset('mascot', sizeClass)
    ?? variantAsset('mascot', 'card')
    ?? CHARACTER_MANIFEST.assets[0];
}

interface VariantChoice {
  variant: ShellyVariant;
  state: ShellyStateId | null;
  usedFallback: boolean;
}

function chooseVariant(input: CharacterResolveInput, directAsset?: CharacterArtAsset): VariantChoice {
  const state = input.state;
  const meta = state && state in SHELLY_STATE_META ? SHELLY_STATE_META[state] : undefined;
  const requested = input.variant ?? directAsset?.variant ?? meta?.variant ?? 'mascot';
  if (!state) {
    const known = CHARACTER_MANIFEST.assets.some((asset) => asset.variant === requested);
    return known ? { variant: requested, state: null, usedFallback: false } : { variant: 'mascot', state: null, usedFallback: true };
  }
  if (!meta) return { variant: 'mascot', state: null, usedFallback: true };
  const requestedIsWorking = WORKING_ART_VARIANTS.has(requested);
  if (meta.workingAttire && !requestedIsWorking) {
    return { variant: meta.variant, state, usedFallback: false };
  }
  // A resting state never shows working attire, even if a caller passed a working picture.
  if (!meta.workingAttire && requestedIsWorking) {
    return { variant: meta.variant, state, usedFallback: true };
  }
  return { variant: requested, state, usedFallback: false };
}

interface SizeChoice {
  sizeClass: CharacterSizeClass;
  scale: number;
}

/**
 * Applies the person's art choice to every size, not only to hero art:
 * - full: one class richer art (tiny to card, card to hero);
 * - minimal: 70% scale, and hero art drops to card;
 * - large mascot off: hero art drops to card at 65% scale, small art stays as it is.
 */
function effectiveSize(sizeClass: CharacterSizeClass, mode: CharacterArtMode, mascotVisible?: boolean): SizeChoice {
  let nextClass: CharacterSizeClass = sizeClass;
  if (mode === 'full') nextClass = nextClass === 'tiny' ? 'card' : 'hero';
  if (mode === 'minimal' && nextClass === 'hero') nextClass = 'card';
  if (mascotVisible === false && nextClass === 'hero') {
    return { sizeClass: 'card', scale: mode === 'minimal' ? 0.7 : 0.65 };
  }
  return { sizeClass: nextClass, scale: mode === 'minimal' ? 0.7 : 1 };
}

function resultOf(resolved: {
  asset: CharacterArtAsset;
  variant: ShellyVariant;
  state: ShellyStateId | null;
  scale: number;
  usedFallback: boolean;
  role: ResolvedCharacterArt['role'];
  characterId: string;
}): ResolvedCharacterArt {
  const meta = resolved.state ? SHELLY_STATE_META[resolved.state] : undefined;
  return {
    assetId: resolved.asset.id,
    characterId: resolved.characterId,
    role: resolved.role,
    state: resolved.state,
    variant: resolved.variant,
    sizeClass: resolved.asset.sizeClass,
    source: resolved.asset.source,
    scale: resolved.scale,
    accessibilityLabel: meta ? `${resolved.asset.accessibilityLabel}: ${meta.label}` : resolved.asset.accessibilityLabel,
    usedFallback: resolved.usedFallback,
  };
}

/** Resolves Shelly or a fallback portrait from one shared manifest. */
export function resolveCharacterArt(input: CharacterResolveInput = {}): ResolvedCharacterArt {
  const directAsset = findCharacterAsset(input.assetId);
  const directMissing = !!input.assetId && !directAsset;
  const requestedClass = sizeClassFor(input.requestedSize, input.sizeClass);
  const size = effectiveSize(requestedClass, input.mode ?? 'standard', input.mascotVisible);
  const unknownCharacter = !!input.characterId && input.characterId !== 'shelly';
  const choice = unknownCharacter || directMissing
    ? { variant: 'mascot' as ShellyVariant, state: input.state ?? null, usedFallback: true }
    : chooseVariant(input, directAsset);

  let asset = variantAsset(choice.variant, size.sizeClass);
  let usedFallback = choice.usedFallback || unknownCharacter || directMissing;
  if (!asset) {
    asset = fallbackAsset(size.sizeClass);
    usedFallback = true;
  }
  if (input.theme && asset.themeSuitability !== 'all' && asset.themeSuitability !== input.theme) {
    asset = fallbackAsset(size.sizeClass);
    usedFallback = true;
  }

  const meta = choice.state ? SHELLY_STATE_META[choice.state] : undefined;
  const safeState = meta ? choice.state : null;
  const role = unknownCharacter ? 'fallback' : input.role ?? asset.role;
  return resultOf({
    asset,
    variant: asset.variant,
    state: safeState,
    scale: size.scale,
    usedFallback,
    role,
    characterId: input.characterId ?? asset.characterId,
  });
}

/** Shortcut for Shelly-only surfaces. */
export function resolveShellyArt(input: Omit<CharacterResolveInput, 'characterId' | 'role'> = {}): ResolvedCharacterArt {
  return resolveCharacterArt({ ...input, characterId: 'shelly', role: 'shelly' });
}

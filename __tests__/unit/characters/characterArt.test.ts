import fs from 'fs';
import path from 'path';
import {
  CHARACTER_MANIFEST,
  SHELLY_STATE_IDS,
  SHELLY_STATE_META,
  SHELLY_VARIANTS,
  WORKING_ART_VARIANTS,
  resolveCharacterArt,
  resolveShellyArt,
  sizeClassFor,
  characterPrefsFromAppearance,
  type ShellyStateId,
} from '../../../src/characters';

const assetsRoot = path.join(__dirname, '../../../src/assets/shelly');

describe('character art assets and manifest', () => {
  it('keeps every original picture and adds smaller tiny and card copies', () => {
    for (const variant of SHELLY_VARIANTS) {
      const original = path.join(assetsRoot, `${variant}.png`);
      const tiny = path.join(assetsRoot, 'tiny', `${variant}.png`);
      const card = path.join(assetsRoot, 'card', `${variant}.png`);
      for (const file of [original, tiny, card]) expect(fs.existsSync(file)).toBe(true);
      expect(fs.statSync(tiny).size).toBeLessThan(fs.statSync(original).size);
      expect(fs.statSync(card).size).toBeLessThan(fs.statSync(original).size);
      expect(fs.statSync(tiny).size).toBeLessThan(fs.statSync(card).size);
    }
  });

  it('covers all 17 variants and all 18 states with unique ids', () => {
    expect(SHELLY_VARIANTS).toHaveLength(17);
    expect(new Set(CHARACTER_MANIFEST.assets.map((asset) => asset.variant)).size).toBe(17);
    expect(CHARACTER_MANIFEST.assets).toHaveLength(51);
    expect(CHARACTER_MANIFEST.states).toHaveLength(18);
    expect(CHARACTER_MANIFEST.states.map((entry) => entry.id)).toEqual(SHELLY_STATE_IDS);
    const ids = CHARACTER_MANIFEST.assets.map((asset) => asset.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const asset of CHARACTER_MANIFEST.assets) {
      expect(asset.source).toBeTruthy();
      expect(asset.themeSuitability).toBeTruthy();
      expect(asset.animationSupport).toBeTruthy();
      expect(asset.accessibilityLabel).toBe('Shelly');
    }
  });

  it('sets working attire only for active work states', () => {
    const working: ShellyStateId[] = ['thinking', 'reading', 'writing', 'working', 'coding', 'planning', 'searching'];
    const resting: ShellyStateId[] = ['idle', 'approval', 'paused', 'offline', 'warning', 'error', 'done', 'voice', 'learning', 'settings', 'syncing'];
    expect(SHELLY_STATE_IDS).toHaveLength(18);
    for (const id of working) expect(SHELLY_STATE_META[id].workingAttire).toBe(true);
    for (const id of resting) expect(SHELLY_STATE_META[id].workingAttire).toBe(false);
    expect([...WORKING_ART_VARIANTS].sort()).toEqual(['coding', 'desk', 'planning', 'research', 'writing']);
    for (const id of SHELLY_STATE_IDS) {
      const meta = SHELLY_STATE_META[id];
      expect(meta.label.length).toBeGreaterThan(1);
      expect(meta.hint.length).toBeGreaterThan(5);
      expect(SHELLY_VARIANTS).toContain(meta.variant);
    }
  });
});

describe('character art resolver', () => {
  it('chooses tiny, card and hero size classes from size or explicit input', () => {
    expect(sizeClassFor(32)).toBe('tiny');
    expect(sizeClassFor(48)).toBe('tiny');
    expect(sizeClassFor(96)).toBe('card');
    expect(sizeClassFor(160)).toBe('card');
    expect(sizeClassFor(240)).toBe('hero');
    expect(sizeClassFor(32, 'hero')).toBe('hero');
    expect(resolveShellyArt({ requestedSize: 24 }).sizeClass).toBe('tiny');
    expect(resolveShellyArt({ requestedSize: 120 }).sizeClass).toBe('card');
    expect(resolveShellyArt({ requestedSize: 300 }).sizeClass).toBe('hero');
  });

  it('applies full, standard, minimal and large-mascot choices to real card and hero sizes', () => {
    const full = resolveShellyArt({ state: 'working', requestedSize: 300, mode: 'full' });
    expect(full.sizeClass).toBe('hero');
    expect(full.scale).toBe(1);
    const standardCard = resolveShellyArt({ variant: 'mascot', requestedSize: 96, mode: 'standard' });
    expect(standardCard.sizeClass).toBe('card');
    const fullCard = resolveShellyArt({ variant: 'mascot', requestedSize: 96, mode: 'full' });
    expect(fullCard.sizeClass).toBe('hero');
    expect(fullCard.scale).toBe(1);
    const fullTiny = resolveShellyArt({ variant: 'mascot', requestedSize: 32, mode: 'full' });
    expect(fullTiny.sizeClass).toBe('card');
    const minimalCard = resolveShellyArt({ variant: 'mascot', requestedSize: 96, mode: 'minimal' });
    expect(minimalCard.sizeClass).toBe('card');
    expect(minimalCard.scale).toBe(0.7);
    const minimal = resolveShellyArt({ state: 'working', requestedSize: 300, mode: 'minimal' });
    expect(minimal.sizeClass).toBe('card');
    expect(minimal.scale).toBe(0.7);
    const noHero = resolveShellyArt({ state: 'working', requestedSize: 300, mascotVisible: false });
    expect(noHero.sizeClass).toBe('card');
    expect(noHero.scale).toBe(0.65);
    const fullWithoutMascot = resolveShellyArt({ state: 'working', requestedSize: 300, mode: 'full', mascotVisible: false });
    expect(fullWithoutMascot.sizeClass).toBe('card');
    expect(fullWithoutMascot.scale).toBe(0.65);
    const small = resolveShellyArt({ state: 'idle', requestedSize: 24, mascotVisible: false });
    expect(small.sizeClass).toBe('tiny');
    expect(small.scale).toBe(1);
  });

  it('enforces working attire from state and falls back for resting states', () => {
    const working = resolveShellyArt({ state: 'coding', variant: 'mascot', requestedSize: 96 });
    expect(working.variant).toBe('coding');
    expect(working.state).toBe('coding');
    expect(working.sizeClass).toBe('card');
    const resting = resolveShellyArt({ state: 'approval', variant: 'coding', requestedSize: 96 });
    expect(resting.variant).toBe('warning');
    expect(resting.usedFallback).toBe(true);
    const offline = resolveShellyArt({ state: 'offline', variant: 'research', requestedSize: 96 });
    expect(offline.variant).toBe('offline');
    const voice = resolveShellyArt({ state: 'voice', variant: 'desk' });
    expect(voice.variant).toBe('joyful');
    expect(voice.accessibilityLabel).toBe('Shelly: Voice mode');
  });

  it('uses a fallback chain and keeps a plain label for variant-only calls', () => {
    const plain = resolveShellyArt({ variant: 'mascot', requestedSize: 64 });
    expect(plain.accessibilityLabel).toBe('Shelly');
    expect(plain.usedFallback).toBe(false);
    const missing = resolveCharacterArt({ characterId: 'unknown-agent', requestedSize: 64, state: 'idle' });
    expect(missing.usedFallback).toBe(true);
    expect(missing.role).toBe('fallback');
    expect(missing.variant).toBe('mascot');
    expect(missing.sizeClass).toBe('card');
    const badAsset = resolveCharacterArt({ assetId: 'no.such.asset', requestedSize: 32 });
    expect(badAsset.usedFallback).toBe(true);
    expect(badAsset.variant).toBe('mascot');
    expect(badAsset.sizeClass).toBe('tiny');
    const badVariant = resolveShellyArt({ variant: 'not-a-variant' as any });
    expect(badVariant.usedFallback).toBe(true);
    expect(badVariant.variant).toBe('mascot');
  });

  it('reads safe character preferences from appearance', () => {
    expect(characterPrefsFromAppearance()).toEqual({ mode: 'standard', mascotVisible: true, mascotMode: 'full', motionEnabled: true });
    expect(characterPrefsFromAppearance({ characterArtMode: 'minimal', mascotVisible: false, characterMotion: false }))
      .toEqual({ mode: 'minimal', mascotVisible: false, mascotMode: 'minimal', motionEnabled: false });
    expect(characterPrefsFromAppearance({ mascotMode: 'hidden' }).mascotVisible).toBe(false);
    expect(characterPrefsFromAppearance({ characterArtMode: 'full' }).mode).toBe('full');
  });
});

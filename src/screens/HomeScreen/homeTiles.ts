/** Which home tiles show and in what order. Pure, so it is tested without a device. */
export interface HomeTilePrefs { order?: string[]; hidden?: string[]; favorites?: string[] }

/** The few tiles that always show on Home: the way to chat, projects, models and settings. Everything else is opt-in. */
export const HOME_CORE_KEYS: readonly string[] = ['chat', 'agent', 'coding', 'projects', 'models', 'load', 'brief', 'language', 'topics', 'settings'];

/** True for a tile that shows on Home without being favorited. */
export const isCoreTile = (key: string): boolean => HOME_CORE_KEYS.includes(key);

/** Tiles hidden on Home by default: everything that is not a core tile, a favorite or a widget the person made. */
export function defaultHiddenTiles(keys: string[], favorites: string[] = []): string[] {
  return keys.filter((k) => !isCoreTile(k) && !k.startsWith('widget-') && !favorites.includes(k));
}

/** All tile keys in the person's order (new tiles from an update go last), with `hidden` ones left out unless `showHidden`. */
export function arrangeTiles(keys: string[], prefs: HomeTilePrefs | undefined, showHidden = false): string[] {
  const known = (prefs?.order ?? []).filter((k) => keys.includes(k));
  const ordered = [...known, ...keys.filter((k) => !known.includes(k))];
  const hidden = new Set(prefs?.hidden ?? []);
  return showHidden ? ordered : ordered.filter((k) => !hidden.has(k));
}

/** Moves one tile a place up or down among all tiles. */
export function moveTile(keys: string[], prefs: HomeTilePrefs | undefined, move: { key: string; by: -1 | 1 }): HomeTilePrefs {
  const { key, by } = move;
  const all = arrangeTiles(keys, prefs, true);
  const i = all.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= all.length) return { ...prefs, order: all };
  [all[i], all[j]] = [all[j], all[i]];
  return { ...prefs, order: all };
}

/** Drops a tile into the place of another one (dragging a tile over it): the dragged tile takes that place and the ones between shift by one. */
export function moveTileTo(keys: string[], prefs: HomeTilePrefs | undefined, move: { key: string; onto: string }): HomeTilePrefs {
  const all = arrangeTiles(keys, prefs, true);
  const from = all.indexOf(move.key);
  const to = all.indexOf(move.onto);
  if (from < 0 || to < 0 || from === to) return { ...prefs, order: all };
  all.splice(to, 0, ...all.splice(from, 1));
  return { ...prefs, order: all };
}

/** Shows or hides a tile. Settings is never hidden: it is the way back. */
export function toggleTile(prefs: HomeTilePrefs | undefined, key: string): HomeTilePrefs {
  if (key === 'settings') return prefs ?? {};
  const hidden = new Set(prefs?.hidden ?? []);
  if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
  return { ...prefs, hidden: [...hidden] };
}

/**
 * Adds or removes a favorite tile. A favorite shows on Home; removing it hides the tile again unless it is a core tile.
 * Settings cannot lose its place: it stays shown.
 */
export function toggleFavoriteTile(prefs: HomeTilePrefs | undefined, key: string): HomeTilePrefs {
  const favorites = new Set(prefs?.favorites ?? []);
  const hidden = new Set(prefs?.hidden ?? []);
  if (favorites.has(key)) {
    favorites.delete(key);
    if (!isCoreTile(key) && key !== 'settings') hidden.add(key);
  } else {
    favorites.add(key);
    hidden.delete(key);
  }
  return { ...prefs, favorites: [...favorites], hidden: [...hidden] };
}

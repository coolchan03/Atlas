import { arrangeTiles, defaultHiddenTiles, moveTile, moveTileTo, toggleFavoriteTile, toggleTile } from '../../src/screens/HomeScreen/homeTiles';

const keys = ['chat', 'projects', 'models', 'settings'];

describe('home tiles', () => {
  it('keep the default order with no choices', () => expect(arrangeTiles(keys, undefined)).toEqual(keys));
  it('follow the saved order and put new tiles last', () => {
    expect(arrangeTiles(keys, { order: ['models', 'chat'] })).toEqual(['models', 'chat', 'projects', 'settings']);
  });
  it('drop a saved tile that no longer exists', () => {
    expect(arrangeTiles(keys, { order: ['gone', 'chat'] })).toEqual(keys);
  });
  it('hide tiles, but show them all while customizing', () => {
    expect(arrangeTiles(keys, { hidden: ['projects'] })).toEqual(['chat', 'models', 'settings']);
    expect(arrangeTiles(keys, { hidden: ['projects'] }, true)).toEqual(keys);
  });
  it('move a tile and stop at the ends', () => {
    expect(moveTile(keys, undefined, { key: 'models', by: -1 }).order).toEqual(['chat', 'models', 'projects', 'settings']);
    expect(moveTile(keys, undefined, { key: 'chat', by: -1 }).order).toEqual(keys);
    expect(moveTile(keys, undefined, { key: 'settings', by: 1 }).order).toEqual(keys);
  });
  it('toggle a tile, and never hide Settings', () => {
    const hidden = toggleTile(undefined, 'chat');
    expect(hidden.hidden).toEqual(['chat']);
    expect(toggleTile(hidden, 'chat').hidden).toEqual([]);
    expect(toggleTile(undefined, 'settings')).toEqual({});
  });
  it('hides everything by default except core tiles, favorites and widgets the person made', () => {
    const all = ['chat', 'projects', 'models', 'settings', 'jobs', 'journal', 'widget-w1'];
    expect(defaultHiddenTiles(all)).toEqual(['jobs', 'journal']);
    expect(defaultHiddenTiles(all, ['journal'])).toEqual(['jobs']);
  });
  it('a favorite shows a hidden tile and removing the favorite hides it again', () => {
    const hidden = { hidden: ['jobs', 'chat'], favorites: [] as string[] };
    const on = toggleFavoriteTile(hidden, 'jobs');
    expect(on.favorites).toEqual(['jobs']);
    expect(on.hidden).toEqual(['chat']);
    const off = toggleFavoriteTile(on, 'jobs');
    expect(off.favorites).toEqual([]);
    expect(off.hidden).toEqual(['chat', 'jobs']);
    // A core tile stays shown when it stops being a favorite.
    expect(toggleFavoriteTile(toggleFavoriteTile(undefined, 'chat'), 'chat').hidden).toEqual([]);
  });
});

describe('moveTileTo', () => {
  const four = ['a', 'b', 'c', 'd'];
  it('puts the dragged tile in the place of the one it is dropped on', () => {
    expect(moveTileTo(four, undefined, { key: 'd', onto: 'b' }).order).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTileTo(four, undefined, { key: 'a', onto: 'c' }).order).toEqual(['b', 'c', 'a', 'd']);
  });
  it('keeps hidden tiles in the order and ignores unknown or same tiles', () => {
    const prefs = { order: ['a', 'b', 'c', 'd'], hidden: ['b'] };
    expect(moveTileTo(four, prefs, { key: 'c', onto: 'a' })).toEqual({ order: ['c', 'a', 'b', 'd'], hidden: ['b'] });
    expect(moveTileTo(four, prefs, { key: 'c', onto: 'c' }).order).toEqual(['a', 'b', 'c', 'd']);
    expect(moveTileTo(four, prefs, { key: 'x', onto: 'c' }).order).toEqual(['a', 'b', 'c', 'd']);
  });
});

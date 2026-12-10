import { fuzzyScore, rankPaletteItems, type PaletteItem } from '../../../src/navigation/commandPalette';

const items: PaletteItem[] = [
  { id: 'settings', label: 'Settings', kind: 'screen' },
  { id: 'newChat', label: 'New chat', kind: 'action' },
  { id: 'sensors', label: 'Sensors', kind: 'screen', keywords: ['compass', 'level'] },
  { id: 'search', label: 'Search chats', kind: 'action' },
];

describe('command palette matching', () => {
  it('returns null when letters do not appear in order', () => {
    expect(fuzzyScore('zz', 'Settings')).toBeNull();
    expect(fuzzyScore('tgs', 'Settings')).not.toBeNull();
    expect(fuzzyScore('gt', 'Settings')).toBeNull();
  });
  it('ranks an exact or prefix match above a scattered one', () => {
    expect(fuzzyScore('set', 'Settings')!).toBeGreaterThan(fuzzyScore('set', 'Assets Event Tab')!);
  });
  it('ranks by best match and matches keywords', () => {
    expect(rankPaletteItems(items, 'nc').map((i) => i.id)).toEqual(['newChat']);
    expect(rankPaletteItems(items, 'compass').map((i) => i.id)).toEqual(['sensors']);
    expect(rankPaletteItems(items, 'set').map((i) => i.id)[0]).toBe('settings');
  });
  it('returns everything for an empty query', () => {
    expect(rankPaletteItems(items, '  ').map((i) => i.id)).toEqual(['settings', 'newChat', 'sensors', 'search']);
  });
});

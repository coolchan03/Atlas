import { SETTINGS_CATEGORIES, searchSettings, settingsPageTitle } from '../../../src/settings/settingsCategories';
import { searchEverything, type SearchData } from '../../../src/search/searchIndex';
import { SYNC_CONFLICTS_SECTION, isSyncConflictsTarget, syncConflictsParams } from '../../../src/screens/storage/syncConflictsTarget';

const data: SearchData = { conversations: [], projects: [], models: [] };

describe('Sync conflicts discoverability', () => {
  it('adds a Settings row that opens Storage at the conflicts section', () => {
    const dataCategory = SETTINGS_CATEGORIES.find((category) => category.id === 'data');
    expect(dataCategory).toBeTruthy();
    const row = dataCategory!.items.find((item) => item.title === 'Sync conflicts');
    expect(row).toMatchObject({ screen: 'StorageSettings', params: syncConflictsParams() });
    expect(row!.keywords).toContain('keep both');
    expect(row!.keywords).toContain('two devices');
    expect(syncConflictsParams()).toEqual({ section: SYNC_CONFLICTS_SECTION });
    expect(isSyncConflictsTarget({ section: 'conflicts' })).toBe(true);
    expect(isSyncConflictsTarget({ section: 'storage' })).toBe(false);
    expect(isSyncConflictsTarget(undefined)).toBe(false);
  });

  it('finds Sync conflicts in Settings search by name and by keep both words', () => {
    const index: Array<{ label: string; route: string }> = [];
    for (const query of ['sync conflicts', 'keep both', 'duplicate merge']) {
      const pages = searchSettings(query, index, settingsPageTitle).pages;
      expect(pages.some((page) => page.screen === 'StorageSettings' && isSyncConflictsTarget(page.params))).toBe(true);
    }
  });

  it('finds Sync conflicts in universal search and keeps the section parameter', () => {
    for (const query of ['sync conflicts', 'keep both']) {
      const hit = searchEverything(query, data).find((result) => result.title === 'Sync conflicts');
      expect(hit).toMatchObject({ kind: 'screen', route: 'StorageSettings', params: { section: 'conflicts' } });
    }
    expect(searchEverything('storage', data).some((result) => result.title === 'Storage')).toBe(true);
  });
});

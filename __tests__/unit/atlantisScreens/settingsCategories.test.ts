import { SETTINGS_CATEGORIES, searchSettings, settingsPageTitle } from '../../../src/settings/settingsCategories';

describe('settings categories', () => {
  it('has the eleven categories in order with no duplicate pages', () => {
    expect(SETTINGS_CATEGORIES.map((c) => c.id)).toEqual(['appearance', 'models', 'agents', 'projects', 'memory', 'tools', 'privacy', 'performance', 'accessibility', 'advanced', 'diagnostics']);
    const screens = SETTINGS_CATEGORIES.flatMap((c) => c.items.filter((i) => !i.params).map((i) => i.screen));
    const counts = new Map<string, number>();
    screens.forEach((s) => counts.set(s, (counts.get(s) || 0) + 1));
    expect([...counts].filter(([, n]) => n > 1).map(([s]) => s).filter((s) => s !== 'Appearance')).toEqual([]);
    expect(screens.filter((s) => s === 'SelfCheck')).toHaveLength(1);
  });

  it('finds pages by name or description and individual settings by label', () => {
    const index = [{ label: 'Temperature', route: 'AgentEdit' }, { label: 'Dark mode', route: 'Appearance' }];
    const r = searchSettings('temp', index, (route) => (route === 'AgentEdit' ? 'Edit agent' : undefined));
    expect(r.settings).toEqual([expect.objectContaining({ label: 'Temperature', route: 'AgentEdit' })]);
    expect(searchSettings('self-check', index, () => undefined).pages.map((p) => p.screen)).toContain('SelfCheck');
    expect(searchSettings('   ', index, () => undefined)).toEqual({ pages: [], settings: [] });
  });

  it('titles a page from its category entry', () => {
    expect(settingsPageTitle('SelfCheck')).toBeTruthy();
    expect(settingsPageTitle('NoSuchRoute')).toBeUndefined();
  });
});

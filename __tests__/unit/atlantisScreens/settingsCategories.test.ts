import { SETTINGS_CATEGORIES, SETTINGS_PLACES, searchSettings, settingsPageTitle } from '../../../src/settings/settingsCategories';

describe('settings categories', () => {
  it('uses the Settings ownership categories in order', () => {
    expect(SETTINGS_CATEGORIES.map((c) => c.id)).toEqual([
      'personalize', 'models', 'memory', 'tools', 'connections', 'privacy', 'data', 'notifications', 'accessibility', 'desktop', 'advanced',
    ]);
    for (const category of SETTINGS_CATEGORIES) {
      expect(category.label.length).toBeGreaterThan(2);
      expect(category.icon.length).toBeGreaterThan(1);
      expect(category.description.length).toBeGreaterThan(5);
      expect(category.items.length).toBeGreaterThan(0);
    }
  });

  it('does not make Agents, Projects, Work or Tasks primary Settings rows', () => {
    const primaryScreens = SETTINGS_CATEGORIES.flatMap((c) => c.items.map((i) => i.screen));
    for (const place of ['AgentsTab', 'AtlasHub', 'Approvals', 'ProjectsTab', 'CodeWorkspace', 'WorkCenter', 'TaskCenter', 'Watchers']) {
      expect(primaryScreens).not.toContain(place);
    }
    // Search-only places still take the person to the right area.
    const placeScreens = SETTINGS_PLACES.map((i) => i.screen);
    for (const place of ['AgentsTab', 'AtlasHub', 'Approvals', 'ProjectsTab', 'CodeWorkspace', 'WorkCenter', 'TaskCenter', 'Watchers']) {
      expect(placeScreens).toContain(place);
    }
  });

  it('keeps every settings page reachable with no duplicate primary route and parameter pair', () => {
    const all = [...SETTINGS_CATEGORIES.flatMap((c) => c.items), ...SETTINGS_PLACES];
    const keys = all.map((i) => `${i.screen}|${JSON.stringify(i.params ?? {})}`);
    expect(new Set(keys).size).toBe(keys.length);
    const screens = new Set(all.map((i) => i.screen));
    const expected = [
      'Appearance', 'BackgroundSettings', 'ModelManager', 'ModelsTab', 'MyModels', 'ModelSettings', 'RemoteServers',
      'BackupServers', 'MemoryCenter', 'MemoryProvider', 'AboutYou', 'Pins', 'Ontology', 'ToolsLibrary', 'Tools',
      'McpServers', 'Skills', 'Hooks', 'SandboxBackend', 'SshHosts', 'GitHub', 'Telegram', 'Channels',
      'SecuritySettings', 'AssistantAccess', 'Help', 'StorageSettings', 'Backup', 'Schedule', 'DeviceInfo', 'LocalApi',
      'SelfCheck', 'ToolAudit', 'AgentsTab', 'AtlasHub', 'Approvals', 'ProjectsTab', 'CodeWorkspace', 'WorkCenter',
      'TaskCenter', 'Watchers',
    ];
    for (const screen of expected) expect(screens.has(screen)).toBe(true);
  });

  it('keeps the Hermes settings pages as primary rows', () => {
    const primary = SETTINGS_CATEGORIES.flatMap((c) => c.items.map((i) => i.screen));
    for (const route of ['Hooks', 'MemoryProvider', 'BackupServers', 'SandboxBackend', 'SshHosts', 'LocalApi']) {
      expect(primary).toContain(route);
    }
  });

  it('finds pages by name or description and individual settings by label', () => {
    const index = [{ label: 'Temperature', route: 'AgentEdit' }, { label: 'Dark mode', route: 'Appearance' }];
    const r = searchSettings('temp', index, (route) => (route === 'AgentEdit' ? 'Edit agent' : undefined));
    expect(r.settings).toEqual([expect.objectContaining({ label: 'Temperature', route: 'AgentEdit' })]);
    expect(searchSettings('self-check', index, () => undefined).pages.map((p) => p.screen)).toContain('SelfCheck');
    expect(searchSettings('   ', index, () => undefined)).toEqual({ pages: [], settings: [] });
  });

  it('finds search-only places in Settings search with the right area title', () => {
    const index: Array<{ label: string; route: string }> = [];
    expect(searchSettings('agent directory', index, settingsPageTitle).pages.map((p) => p.screen)).toContain('AgentsTab');
    expect(searchSettings('work center', index, settingsPageTitle).pages.map((p) => p.screen)).toContain('WorkCenter');
    expect(searchSettings('projects', index, settingsPageTitle).pages.map((p) => p.screen)).toContain('ProjectsTab');
    expect(searchSettings('code workspace', index, settingsPageTitle).pages.map((p) => p.screen)).toContain('CodeWorkspace');
    expect(searchSettings('scheduled tasks', index, settingsPageTitle).pages.map((p) => p.screen)).toContain('TaskCenter');
    expect(settingsPageTitle('AgentsTab')).toBe('Agent directory');
    expect(settingsPageTitle('WorkCenter')).toBe('Work center');
  });

  it('titles a page from its category entry or search-only place', () => {
    expect(settingsPageTitle('SelfCheck')).toBeTruthy();
    expect(settingsPageTitle('AgentsTab')).toBeTruthy();
    expect(settingsPageTitle('NoSuchRoute')).toBeUndefined();
  });
});

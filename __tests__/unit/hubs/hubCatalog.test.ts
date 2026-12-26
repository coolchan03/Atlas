/** S2-05 pure data: connection categories are honest, learn links point to real tools, and Game Sheets start hidden. */
import {
  CONNECTION_CATEGORIES, CONNECTION_ENTRIES, connectionsByCategory,
} from '../../../src/hubs/connectionCatalog';
import { LEARN_LANGUAGE_LINKS, LEARN_TUTOR_LINKS } from '../../../src/hubs/learnDestinations';
import { connectionsAutomationTabs } from '../../../src/hubs/ConnectionsAutomationHubScreen';
import { learnTabs } from '../../../src/hubs/LearnHubScreen';
import { DEFAULT_HIDDEN_TOOLS, migrateHiddenTools } from '../../../src/toolsLibrary/hiddenTools';

describe('Connections & Automation catalogue', () => {
  it('groups every entry under the four required categories in a fixed order', () => {
    expect(CONNECTION_CATEGORIES.map((c) => c.id)).toEqual(['free', 'key-required', 'oauth', 'local']);
    const groups = connectionsByCategory();
    expect(groups.map((g) => g.category.id)).toEqual(['free', 'key-required', 'oauth', 'local']);
    for (const group of groups) expect(group.entries.length).toBeGreaterThan(0);
    for (const entry of CONNECTION_ENTRIES) {
      expect(entry.screen.length).toBeGreaterThan(0);
      expect(entry.costNote.length).toBeGreaterThan(0);
      expect(entry.testNote.length).toBeGreaterThan(0);
    }
  });

  it('does not call a key or paid provider free, and points to existing setup and test screens', () => {
    const byId = Object.fromEntries(CONNECTION_ENTRIES.map((e) => [e.id, e]));
    expect(byId['remote-api'].category).toBe('key-required');
    expect(byId['remote-api'].costNote).toMatch(/charge|price|cost|paid/i);
    expect(byId['failover-keys'].category).toBe('key-required');
    expect(byId['failover-keys'].costNote).toMatch(/charge|price|cost|paid/i);
    expect(byId.github.category).toBe('key-required');
    expect(byId['mcp-oauth'].category).toBe('oauth');
    expect(byId.github.getKeyLinks?.[0]?.url).toBe('https://github.com/settings/tokens');
    expect(byId['telegram-bot'].getKeyLinks?.[0]?.url).toBe('https://t.me/BotFather');
    expect(byId.github.testNote).toMatch(/Test connection/);
    expect(byId['mcp-oauth'].testNote).toMatch(/Sign in/);
    expect(byId['local-api'].category).toBe('local');
    expect(byId.hooks.category).toBe('local');
    expect(byId['failover-keys'].screen).toBe('ModelHub');
    expect(byId['failover-keys'].params).toEqual({ tab: 'backup' });
    expect(connectionsAutomationTabs().map((t) => t.id)).toEqual(['overview', 'mcp', 'apis', 'hooks']);
  });
});

describe('Learn hub destinations', () => {
  it('keeps tutor, practice, travel phrases and languages as links to the existing screens', () => {
    const screens = [...LEARN_TUTOR_LINKS, ...LEARN_LANGUAGE_LINKS].map((l) => l.screen);
    expect(screens).toEqual(expect.arrayContaining(['TeachList', 'TeachBack', 'AskNotes', 'Practice', 'Roundtable', 'Phrases', 'Translator', 'Language', 'Trip']));
    expect(LEARN_LANGUAGE_LINKS.find((l) => l.screen === 'Phrases')?.title).toBe('Travel phrases');
    const ids = [...LEARN_TUTOR_LINKS, ...LEARN_LANGUAGE_LINKS].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(learnTabs().map((t) => t.id)).toEqual(['planner', 'exams', 'story', 'materials', 'tutor', 'languages']);
  });
});

describe('Game Sheets hidden from primary menus', () => {
  it('hides Game sheets and dice by default and on upgrade once, without losing other hidden tools', () => {
    expect(DEFAULT_HIDDEN_TOOLS).toContain('app:GameSheets');
    expect(DEFAULT_HIDDEN_TOOLS).toContain('calculator');
    expect(migrateHiddenTools({ hidden: ['calculator', 'my-tool'] }, 1)).toEqual({ hidden: ['calculator', 'my-tool', 'app:GameSheets'] });
    expect(migrateHiddenTools({ hidden: ['app:GameSheets'] }, 1)).toEqual({ hidden: ['app:GameSheets'] });
    // After the upgrade, unhiding it again stays respected on the next load.
    expect(migrateHiddenTools({ hidden: ['calculator'] }, 2)).toEqual({ hidden: ['calculator'] });
    expect(migrateHiddenTools(null, 1)).toEqual({ hidden: ['app:GameSheets'] });
  });
});

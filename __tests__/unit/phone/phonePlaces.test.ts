import { PHONE_PLACES, PHONE_SETTINGS, offBar, matchPlaces } from '../../../src/phone/phonePlaces';
import { groupTools, TOOL_SETTINGS } from '../../../src/phone/toolsCatalog';
import { planShell } from '../../../src/design/shell';
import { resolveShellNav } from '../../../src/utils/navBar';

const barFor = (easyMode: boolean, navBar?: any) =>
  resolveShellNav(navBar, planShell({ width: 390, height: 844, target: 'android', easyMode }).destinations).visible;
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('phone More places', () => {
  it('a phone bar shows Chats, Projects, Agents, Tools and More', () => {
    expect(barFor(false)).toEqual(['chats', 'workspace', 'agents', 'tools', 'more']);
  });

  it('More leaves out what is on the default phone bar, and keeps Home, Models, Documents and Memory', () => {
    const more = ids(offBar(PHONE_PLACES, barFor(false)));
    for (const gone of ['chats', 'projects', 'agents', 'tools']) expect(more).not.toContain(gone);
    expect(more).toEqual(['home', 'artifacts', 'tasks', 'documents', 'models', 'knowledge']);
    expect(ids(offBar(PHONE_SETTINGS, barFor(false)))).toEqual(['settings', 'appearance', 'diagnostics']);
  });

  it('Easy Mode (Home, Chats, More) still reaches Projects, Agents and Tools from More', () => {
    expect(barFor(true)).toEqual(['home', 'chats', 'more']);
    const more = ids(offBar(PHONE_PLACES, barFor(true)));
    expect(more).toEqual(expect.arrayContaining(['projects', 'agents', 'tools', 'models']));
    expect(more).not.toContain('home');
  });

  it('a bar the person arranged with Settings on it leaves Settings out of More', () => {
    const bar = barFor(false, { order: ['home', 'chats', 'settings'], hidden: ['workspace', 'models', 'emergency', 'library', 'brief', 'compass', 'phrases', 'recorder', 'survival', 'language', 'agents', 'artifacts', 'tools', 'tasks', 'more'] });
    expect(bar).toEqual(['home', 'chats', 'settings']);
    expect(ids(offBar(PHONE_SETTINGS, bar))).toEqual(['appearance', 'diagnostics']);
  });

  it('every place opens a tab or a screen', () => {
    for (const p of [...PHONE_PLACES, ...PHONE_SETTINGS]) expect(!!(p.tab || p.screen)).toBe(true);
  });

  it('search matches every typed word in the title or description', () => {
    expect(ids(matchPlaces(PHONE_PLACES, 'memory'))).toEqual(['knowledge']);
    expect(ids(matchPlaces(PHONE_PLACES, '  '))).toEqual(ids(PHONE_PLACES));
    expect(ids(matchPlaces(PHONE_PLACES, 'download models'))).toEqual(['models']);
  });
});

describe('Tools destination groups', () => {
  const tiles = [
    { screen: 'CanvasWidget', icon: 'layers', title: 'Make a widget', meta: 'm', id: 'a' },
    { screen: 'OfflineFeed', icon: 'rss', title: 'Offline feed', meta: 'm', id: 'b' },
    { action: 'coding-chat', icon: 'code', title: 'Coding chat', meta: 'm', id: 'c' },
  ];

  it('puts widgets first, then tools, then the tool switches', () => {
    const groups = groupTools(tiles);
    expect(ids(groups)).toEqual(['widgets', 'tools', 'settings']);
    expect(ids(groups[0].entries)).toEqual(['a']);
    expect(ids(groups[1].entries)).toEqual(['b', 'c']);
    expect(groups[1].entries[1].action).toBe('coding-chat');
    expect(groups[2].entries).toBe(TOOL_SETTINGS);
    expect(groups[2].entries[0].screen).toBe('Tools');
  });

  it('drops an empty group', () => {
    expect(ids(groupTools([tiles[1]]))).toEqual(['tools', 'settings']);
  });
});

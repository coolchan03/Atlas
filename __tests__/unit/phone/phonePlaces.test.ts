import { PHONE_PLACES, PHONE_SETTINGS, offBar, matchPlaces } from '../../../src/phone/phonePlaces';
import { planShell } from '../../../src/design/shell';
import { resolveShellNav } from '../../../src/utils/navBar';

const barFor = (easyMode: boolean, navBar?: any) =>
  resolveShellNav(navBar, planShell({ width: 390, height: 844, target: 'android', easyMode }).destinations).visible;
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('phone More places', () => {
  it('a phone bar shows Chats, Projects, Agents, Tools and More', () => {
    expect(barFor(false)).toEqual(['chats', 'workspace', 'agents', 'tools', 'more']);
  });

  it('More leaves out what is on the default phone bar, and keeps Home, Models, hubs and Sync conflicts', () => {
    const more = ids(offBar(PHONE_PLACES, barFor(false)));
    for (const gone of ['chats', 'projects', 'agents', 'tools']) expect(more).not.toContain(gone);
    expect(more).toEqual([
      'home', 'artifacts', 'tasks', 'documents', 'files-folders', 'learning-memory', 'connections', 'power-hub', 'learn',
      'models', 'model-manager', 'knowledge', 'sync-conflicts',
    ]);
    expect(ids(offBar(PHONE_SETTINGS, barFor(false)))).toEqual(['settings']);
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
    expect(ids(offBar(PHONE_SETTINGS, bar))).toEqual([]);
  });

  it('every place opens a tab or a screen', () => {
    for (const p of [...PHONE_PLACES, ...PHONE_SETTINGS]) expect(!!(p.tab || p.screen)).toBe(true);
  });

  it('opens installed model management in the Models hub, not a separate manager screen', () => {
    const installed = PHONE_PLACES.find((p) => p.id === 'model-manager');
    expect(installed?.screen).toBe('ModelHub');
    expect(installed?.params).toEqual({ tab: 'installed' });
    expect(PHONE_PLACES.some((p) => p.screen === 'ModelManager')).toBe(false);
  });

  it('search matches every typed word in the title or description', () => {
    expect(ids(matchPlaces(PHONE_PLACES, 'learning memory'))).toEqual(['learning-memory']);
    expect(ids(matchPlaces(PHONE_PLACES, '  '))).toEqual(ids(PHONE_PLACES));
    expect(ids(matchPlaces(PHONE_PLACES, 'download models'))).toEqual(['models']);
  });
});


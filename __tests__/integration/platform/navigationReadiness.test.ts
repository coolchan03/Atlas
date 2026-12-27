/** Live navigation guards (audit A01) and A11 platform labels. Source-level checks with real readiness rules. */
import { Alert } from 'react-native';
import { pressGuarded, openScreenGuarded, menuScreenReady } from '../../../src/navigation/navigateGuarded';
import { navigationRef } from '../../../src/utils/navigationRef';
import { navigationReadiness } from '../../../src/platform/actionReadiness';
import { APP_UTILITIES } from '../../../src/toolsLibrary/appUtilities';

afterEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  jest.restoreAllMocks();
});

describe('guarded destination presses', () => {
  it('uses the recursive open-action check for menu visibility and fails closed on unknown screens', () => {
    expect(menuScreenReady('Chat', 'android')).toBe(true);
    expect(menuScreenReady('Database', 'android')).toBe(false);
    expect(menuScreenReady('Database', 'windows')).toBe(true);
    expect(menuScreenReady('NotDeclaredScreen', 'web')).toBe(false);
    expect(navigationReadiness('NotDeclaredScreen', 'web').reason).toMatch(/not declared/);
  });

  it('opens a statically ready screen at once', async () => {
    const open = jest.fn();
    const ok = await pressGuarded('Chat', open, { target: 'android' });
    expect(ok).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('refuses a blocked screen with a plain setup reason and shows it', async () => {
    const open = jest.fn();
    const blocked: string[] = [];
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const ok = await pressGuarded('Database', open, { target: 'android', onBlocked: (message) => blocked.push(message) });
    expect(ok).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(blocked[0]).toMatch(/Windows app/);
    await pressGuarded('NotDeclaredScreen', open, { target: 'web' });
    expect(alert).toHaveBeenCalledWith('Cannot open NotDeclaredScreen', expect.stringMatching(/not declared/));
  });

  it('probes live readiness before opening a screen that needs setup', async () => {
    (globalThis as { atlasHost?: unknown }).atlasHost = { shell: { run: jest.fn() }, db: { query: jest.fn() } };
    const open = jest.fn();
    const ok = await pressGuarded('Database', open, { target: 'windows' });
    expect(ok).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('checks the nested tab for a Main navigation and refuses a blocked tab', async () => {
    const navigate = jest.fn();
    const isReady = jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    Object.assign(navigationRef, { navigate });
    const blocked: string[] = [];
    const ok = await openScreenGuarded('Main', { screen: 'Database' }, { target: 'android', onBlocked: (message) => blocked.push(message) });
    expect(ok).toBe(false);
    expect(isReady).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(blocked[0]).toMatch(/Windows app/);
  });
});

describe('platform labels (A11)', () => {
  it('describes widgets as in-app on every build and home-screen only on Android', () => {
    const widgets = APP_UTILITIES.find((utility) => utility.route === 'WidgetStudio');
    expect(widgets?.description).toMatch(/in-app widget/);
    expect(widgets?.description).toMatch(/home-screen widgets on Android/);
  });

  it('labels Android Agent Mode and the Windows Voicebox path truthfully', () => {
    expect(APP_UTILITIES.find((utility) => utility.route === 'AndroidAgentMode')?.title).toBe('Android Agent Mode');
    expect(APP_UTILITIES.find((utility) => utility.route === 'VoiceLab')?.description).toMatch(/Windows uses the desktop Voicebox server/);
  });
});

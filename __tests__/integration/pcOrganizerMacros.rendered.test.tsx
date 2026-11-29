/**
 * The Windows app's organizer and macros, with only the app's main process faked (window.atlasHost.control): the organizer screen makes a plan,
 * applies it and undoes it; a macro is recorded from what Atlas did, edited, played, and stops at the first step the person refuses.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('plans, applies and undoes a tidy; records, builds, plays and stops a macro', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const sent: Array<[string, any]> = [];
  let refuse: string | null = null;
  (globalThis as any).atlasHost = { control: { call: jest.fn(async (action: string, args: any) => {
    sent.push([action, args]);
    if (refuse === action) return { ok: false, error: 'The person said no.' };
    if (action === 'files.scan') return { ok: true, result: { root: args.path, files: 3, totalSize: '1.0 MB', truncated: false, byKind: [{ kind: 'Images', count: 2, size: '0.9 MB' }], largest: [{ path: 'C:\\d\\big.png', size: '0.8 MB' }], oldest: [], biggestFolders: [] } };
    if (action === 'files.plan') return { ok: true, result: { planId: 'p1', moves: 3, by: args.by, preview: 'Move 3 files inside C:\\d into sub-folders.\n  Images: 2' } };
    if (action === 'files.organize') return { ok: true, result: { moved: 3, skippedCount: 0 } };
    if (action === 'files.undo') return { ok: true, result: { restored: 3, couldNotRestoreCount: 0 } };
    return { ok: true, result: { done: true } };
  }) } };
  const { OrganizerScreen } = require('../../src/pc/OrganizerScreen');
  const { MacrosScreen } = require('../../src/macros/MacrosScreen');
  const { useMacros } = require('../../src/macros/store');
  const { pcCall } = require('../../src/pc/client');

  const org = rtl.render(React.createElement(OrganizerScreen));
  rtl.fireEvent.changeText(org.getByTestId('org-folder'), 'C:\\d');
  await rtl.act(async () => { rtl.fireEvent.press(org.getByTestId('org-scan')); });
  expect(await org.findByText(/3 files, 1.0 MB/)).toBeTruthy();
  expect(org.getByText(/Images 2 \(0.9 MB\)/)).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(org.getByTestId('org-plan-type')); });
  expect(await org.findByText(/Images: 2/)).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(org.getByTestId('org-apply')); });
  expect(sent.find(([a]) => a === 'files.organize')![1]).toEqual({ planId: 'p1' }); // only the plan's id is sent: the app shows and applies its own copy
  expect(await org.findByText(/Moved 3 files/)).toBeTruthy();
  expect(org.queryByTestId('org-apply')).toBeNull();
  await rtl.act(async () => { rtl.fireEvent.press(org.getByTestId('org-undo')); });
  expect(await org.findByText(/Put back 3 files/)).toBeTruthy();

  // Recording notes what worked and may be repeated (not the organizer or reading actions).
  useMacros.setState({ macros: [], recording: null });
  const mac = rtl.render(React.createElement(MacrosScreen));
  rtl.fireEvent.changeText(mac.getByTestId('macro-name'), 'Morning');
  rtl.fireEvent.press(mac.getByTestId('macro-record'));
  await rtl.act(async () => { await pcCall('open.target', { target: 'https://example.com' }); await pcCall('files.scan', { path: 'C:\\d' }); await pcCall('keys.press', { keys: 'ctrl+t' }); await pcCall('processes.stop', { name: 'x' }); });
  expect(mac.getByTestId('macro-count').props.children.join('')).toMatch(/2 steps so far/);
  rtl.fireEvent.press(mac.getByTestId('macro-stop-record'));
  const saved = useMacros.getState().macros[0];
  expect(saved.name).toBe('Morning');
  expect(saved.steps.map((s: { action: string }) => s.action)).toEqual(['open.target', 'keys.press']);

  // Build one by hand with a wait, then play: steps go in order, and a refusal stops the rest.
  rtl.fireEvent.press(mac.getByTestId('macro-add-wait'));
  rtl.fireEvent.changeText(mac.getByTestId('macro-value'), '1');
  rtl.fireEvent.press(mac.getByTestId('macro-add-step'));
  rtl.fireEvent.press(mac.getByTestId('macro-add-notify'));
  rtl.fireEvent.changeText(mac.getByTestId('macro-value'), 'Done');
  rtl.fireEvent.press(mac.getByTestId('macro-add-step'));
  rtl.fireEvent.changeText(mac.getByTestId('macro-name'), 'Hand made');
  rtl.fireEvent.press(mac.getByTestId('macro-save-draft'));
  expect(useMacros.getState().macros).toHaveLength(2);
  sent.length = 0; refuse = 'keys.press';
  jest.useFakeTimers();
  const p = rtl.act(async () => { rtl.fireEvent.press(mac.getByTestId(`macro-play-${saved.id}`)); await jest.advanceTimersByTimeAsync(2000); });
  await p;
  jest.useRealTimers();
  expect(sent.map(([a]) => a)).toEqual(['open.target', 'keys.press']);
  expect(await mac.findByText(/Stopped at step 2: The person said no\./)).toBeTruthy();
  delete (globalThis as any).atlasHost;
});

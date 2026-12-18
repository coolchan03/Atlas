/** The Windows app has no Atlas emergency entry (device feedback row 28); the web and phone builds keep it. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('shows the emergency shortcut on the web build and hides it in the Windows app', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { EmergencyShortcut } = require('../../src/shell/EmergencyShortcut');

  const web = rtl.render(React.createElement(EmergencyShortcut));
  expect(web.queryByTestId('emergency-shortcut')).toBeTruthy();
  web.unmount();

  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const windows = rtl.render(React.createElement(EmergencyShortcut));
  expect(windows.queryByTestId('emergency-shortcut')).toBeNull();
});

/** The chat header has no back button in the Windows app (device feedback row 25); the sidebar does that job there. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

const headerProps = () => ({
  styles: new Proxy({}, { get: () => ({}) }),
  colors: { text: '#000', textMuted: '#777', primary: '#0a0', surface: '#fff', border: '#ccc' },
  activeConversation: null,
  activeProject: null,
  navigation: { goBack: jest.fn() },
  onOpenModels: jest.fn(),
  setShowSettingsPanel: jest.fn(),
  setShowProjectSelector: jest.fn(),
});

it('keeps the back button on the web build and drops it in the Windows app', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ChatHeader } = require('../../src/screens/ChatScreen/ChatScreenComponents');

  const web = rtl.render(React.createElement(ChatHeader, headerProps()));
  expect(web.queryByLabelText('Go back')).toBeTruthy();
  web.unmount();

  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const windows = rtl.render(React.createElement(ChatHeader, headerProps()));
  expect(windows.queryByLabelText('Go back')).toBeNull();
});

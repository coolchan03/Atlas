/**
 * Saved work the agent leaves on the phone: a program reads a workspace file as its input, and a saved test suite
 * can be run and deleted from the activity screen. Fakes only the WebView, as the playground test does.
 */
/* eslint-disable no-new-func -- the fake WebView evaluates the injected script, as the device does */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const FakeWebView = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        const win = { ReactNativeWebView: { postMessage: (raw: string) => setTimeout(() => props.onMessage?.({ nativeEvent: { data: raw } }), 0) } };
        new Function('window', script)(win);
      },
    }));
    React.useEffect(() => { setTimeout(() => props.onLoadEnd?.({ nativeEvent: { url: 'about:blank' } }), 0); }, []);
    return React.createElement(View, { testID: props.testID });
  });
  return { __esModule: true, default: FakeWebView, WebView: FakeWebView };
});

it('a program reads a workspace file as its input, and a saved suite runs and deletes from the activity screen', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CodeSandboxHost } = require('../../../src/components/CodeSandboxHost');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  const { runSandboxTool } = require('../../../src/services/sandbox/sandboxTools');
  const { workspaceDir } = require('../../../src/atlasTools/deviceTools');
  const RNFS = require('react-native-fs');

  rtl.render(React.createElement(CodeSandboxHost));
  await rtl.act(async () => { await new Promise((r) => setTimeout(r, 10)); });

  // Written straight to the workspace: writeFile would ask the person first.
  await RNFS.writeFile(`${await workspaceDir()}/notes-for-test.txt`, 'hello from a file', 'utf8');
  let out = '';
  await rtl.act(async () => { out = await runSandboxTool({ code: 'return input.toUpperCase();', file: 'notes-for-test.txt' }); });
  expect(out).toContain('=> HELLO FROM A FILE');

  await rtl.act(async () => {
    await runSandboxTool({ tests: JSON.stringify([{ name: 'smoke', code: 'assertEqual(3 * 3, 9)' }]), save_as: 'Smoke' });
  });

  const view = rtl.render(React.createElement(AgentActivityScreen));
  expect(view.getByTestId('activity-suites')).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('suite-run-Smoke')); });
  await rtl.act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(view.getByTestId('suite-result-Smoke').props.children).toContain('PASS smoke');

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('suite-delete-Smoke')); });
  expect(view.queryByTestId('suite-Smoke')).toBeNull();
});

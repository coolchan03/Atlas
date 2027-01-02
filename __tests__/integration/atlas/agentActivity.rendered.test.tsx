/* eslint-disable no-new-func -- the fake WebView evaluates the injected script, as the device does */
/**
 * The activity screen shows what the agent did in the playground: each run, its outcome, and nothing typed.
 * Fakes only the WebView, as the playground test does.
 */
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

it('shows each playground run with its outcome, and never shows typed text', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CodeSandboxHost } = require('../../../src/components/CodeSandboxHost');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  const { runSandboxTool } = require('../../../src/services/sandbox/sandboxTools');
  const { agentActivity } = require('../../../src/services/agentActivity');

  rtl.render(React.createElement(CodeSandboxHost));
  await rtl.act(async () => { await runSandboxTool({ code: "console.log('hello agent');" }); });
  await rtl.act(async () => { await runSandboxTool({ code: 'assertEqual(1, 2)' }).catch(() => undefined); });
  agentActivity.record({ area: 'browser', tool: 'browse_type', summary: 'typed into [4]', status: 'done', detail: 'Typed into "Card number".' });

  const view = rtl.render(React.createElement(AgentActivityScreen));
  const rows = view.getAllByTestId(/^activity-row-/);
  expect(rows).toHaveLength(3);
  expect(view.getAllByText('Ran code')).toHaveLength(2);
  expect(view.getByText('Typed into a field')).toBeTruthy();
  expect(view.getAllByText(/hello agent/).length).toBeGreaterThan(0);
  expect(view.getAllByText(/Expected 2 but got 1/).length).toBeGreaterThan(0);
  expect(view.getAllByText('Failed').length).toBeGreaterThan(0);
  expect(view.queryByText(/hunter2/)).toBeNull();
});

it('offers a next step when there is no activity yet', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  const { agentActivity } = require('../../../src/services/agentActivity');

  agentActivity.clear();
  const view = rtl.render(React.createElement(AgentActivityScreen));
  expect(view.getByTestId('activity-empty')).toBeTruthy();
  expect(view.getByText('Open Chats')).toBeTruthy();
});

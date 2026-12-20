/* eslint-disable no-new-func -- the fake WebView evaluates the injected script, as the device does */
/** The Feature tests screen runs the real automated checks for coding, tools, steps, books and agent control. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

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

it('runs the real main-feature checks and reports their results', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CodeSandboxHost } = require('../../src/components/CodeSandboxHost');
  const { QualityChecklistScreen } = require('../../src/screens/QualityChecklistScreen');

  rtl.render(React.createElement(CodeSandboxHost));
  await rtl.act(async () => { await new Promise((r) => setTimeout(r, 10)); });

  const view = rtl.render(React.createElement(QualityChecklistScreen));
  await rtl.waitFor(() => expect(view.getByTestId('quality-check-summary')).toBeTruthy(), { timeout: 30000 });
  for (const id of ['coding-run', 'coding-tests', 'coding-agent', 'tools', 'steps', 'book', 'agent-activity', 'browser-control']) {
    expect(view.getByTestId(`quality-check-${id}`)).toBeTruthy();
    expect(view.getByTestId(`quality-check-${id}-time`)).toBeTruthy();
  }
  expect(view.getByTestId('quality-check-total')).toBeTruthy();
  const { desktopExtrasAvailable } = require('../../src/windowsHost/host');
  if (desktopExtrasAvailable()) expect(view.getByTestId('quality-check-screen-control')).toBeTruthy();
  else expect(view.queryByTestId('quality-check-screen-control')).toBeNull();
  const summary = view.getByTestId('quality-check-summary').props.children;
  expect(summary).toMatch(/passed/);
  expect(summary).not.toMatch(/failed/);
}, 30000);

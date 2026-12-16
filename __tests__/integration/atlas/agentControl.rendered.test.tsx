/* eslint-disable no-new-func -- the fake WebView evaluates the injected script, as the device does */
/**
 * Agent control on screen: the activity log can be exported, and Stop ends a running program and stops new work
 * for two minutes, with the banner saying so. Fakes only the WebView, as the playground test does.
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

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

it('exports the activity log as text, and stops a running program when the person presses Stop', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Share } = require('react-native');
  const { CodeSandboxHost } = require('../../../src/components/CodeSandboxHost');
  const { AgentStatusBanner } = require('../../../src/components/AgentStatusBanner');
  const { AgentActivityScreen } = require('../../../src/screens/AgentActivityScreen');
  const { runSandboxTool } = require('../../../src/services/sandbox/sandboxTools');

  rtl.render(React.createElement(CodeSandboxHost));
  await rtl.act(async () => { await pause(10); });

  // Export: the activity screen shares the log as plain text.
  await rtl.act(async () => { await runSandboxTool({ code: "console.log('exported line');" }); });
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  const screen = rtl.render(React.createElement(AgentActivityScreen));
  rtl.fireEvent.press(screen.getByTestId('activity-export'));
  expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('exported line') }));
  share.mockRestore();

  // Stop: a program that is still running is ended, and new work is refused.
  const banner = rtl.render(React.createElement(AgentStatusBanner));
  expect(banner.queryByTestId('agent-status')).toBeNull();
  const running = runSandboxTool({ code: 'await new Promise((r) => setTimeout(r, 200)); return 1;' });
  running.catch(() => undefined);
  await rtl.act(async () => { await pause(20); });
  expect(banner.getByText(/Atlantis is working: await new Promise/)).toBeTruthy();

  await rtl.act(async () => { rtl.fireEvent.press(banner.getByTestId('agent-stop')); });
  await expect(running).rejects.toThrow('The person stopped the agent');
  await expect(runSandboxTool({ code: 'return 2;' })).rejects.toThrow('The person stopped the agent');
  await rtl.act(async () => { await pause(10); });
  expect(banner.getByText(/will not browse or run code for two minutes/)).toBeTruthy();
});

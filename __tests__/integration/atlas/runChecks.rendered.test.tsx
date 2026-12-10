/* eslint-disable no-new-func -- the fake WebView evaluates the injected script, as the device does */
/**
 * run_checks, through the tool call the model makes: the cases run in the playground and the answer ends with a verdict.
 * A case that loops forever is stopped by the time limit and counted as a failure. Fakes only the WebView.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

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

it('runs the cases through the tool call and ends with CHECKS PASSED, or CHECKS FAILED when one case fails', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CodeSandboxHost } = require('../../../src/components/CodeSandboxHost');
  const { runChecksTool } = require('../../../src/services/sandbox/sandboxTools');
  rtl.render(React.createElement(CodeSandboxHost));
  await rtl.act(async () => { await pause(10); });

  const passing = JSON.stringify([{ name: 'adds', code: 'assertEqual(1 + 1, 2);' }, { name: 'reads input', code: 'assertEqual(input, "hi");', input: 'hi' }]);
  const ok = { content: await rtl.act(async () => runChecksTool({ tests: passing })) };
  expect(ok.content).toContain('PASS adds');
  expect(ok.content).toContain('2 of 2 passed.');
  expect(ok.content.trim().endsWith('CHECKS PASSED')).toBe(true);

  const mixed = JSON.stringify([{ name: 'good', code: 'assertEqual(2, 2);' }, { name: 'bad', code: 'assertEqual(1, 2);' }]);
  const failed = { content: await rtl.act(async () => runChecksTool({ tests: mixed })) };
  expect(failed.content).toContain('FAIL bad');
  expect(failed.content.trim().endsWith('CHECKS FAILED')).toBe(true);
}, 30000);

it('refuses a call that names neither a suite nor cases, and is offered to the model as a tool', async () => {
  installNativeBoundary({ fs: true });
  const { runChecksTool } = require('../../../src/services/sandbox/sandboxTools');
  const { AVAILABLE_TOOLS } = require('../../../src/services/tools/registry');
  await expect(runChecksTool({})).rejects.toThrow(/saved suite name, or a JSON list of tests/);
  expect(AVAILABLE_TOOLS.some((t: { id: string }) => t.id === 'run_checks')).toBe(true);
});

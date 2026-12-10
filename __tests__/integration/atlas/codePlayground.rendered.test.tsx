/* eslint-disable no-new-func -- the fake WebView evaluates the injected script, as the device does */
/**
 * The code playground: the model writes a program, the app runs it, and the model reads the
 * output or the error. Fakes only the WebView: the injected runner really runs in the test.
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

it('runs the code the model writes and tells it what went wrong', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CodeSandboxHost } = require('../../../src/components/CodeSandboxHost');
  const { runSandboxTool } = require('../../../src/services/sandbox/sandboxTools');

  rtl.render(React.createElement(CodeSandboxHost));

  let out = '';
  await rtl.act(async () => { out = await runSandboxTool({ code: "console.log('total', [1, 2, 3].reduce((a, b) => a + b, 0)); await null; return 'done';" }); });
  expect(out).toContain('total 6');
  expect(out).toContain('=> done');

  await rtl.act(async () => { out = await runSandboxTool({ code: 'const x = ;' }); });
  expect(out).toContain('The code failed.');
  expect(out).toContain('SyntaxError');

  await rtl.act(async () => { out = await runSandboxTool({ code: "console.log('before'); throw new Error('boom');" }); });
  expect(out).toContain('before');
  expect(out).toContain('Error: boom');

  await rtl.act(async () => { out = await runSandboxTool({ code: "return input.toUpperCase();", input: 'pine' }); });
  expect(out).toContain('=> PINE');

  await rtl.act(async () => {
    out = await runSandboxTool({
      tests: JSON.stringify([
        { name: 'sum', code: 'assertEqual(2 + 2, 4)' },
        { name: 'wrong', code: "assertEqual('a', 'b', 'letters')" },
        { name: 'reads input', code: 'assert(input.length === 3, "length")', input: 'abc' },
      ]),
    });
  });
  expect(out).toContain('PASS sum');
  expect(out).toContain('FAIL wrong: Error: Expected "b" but got "a" (letters)');
  expect(out).toContain('PASS reads input');
  expect(out).toContain('2 of 3 passed.');

  // Saved suites: a named set of cases runs again later without being typed again.
  await rtl.act(async () => {
    out = await runSandboxTool({ tests: JSON.stringify([{ name: 'adds', code: 'assertEqual(1 + 1, 2)' }]), save_as: 'Math basics' });
  });
  expect(out).toContain('PASS adds');
  await rtl.act(async () => { out = await runSandboxTool({ suite: 'Math basics' }); });
  expect(out).toContain('1 of 1 passed.');
  await rtl.act(async () => { out = await runSandboxTool({ suite: 'Missing' }).catch((e: Error) => e.message); });
  expect(out).toContain('There is no saved suite called "Missing".');

  // A checked page's runner script must at least be valid JavaScript before it is sent to the page.
  const { checkPageScript } = require('../../../src/services/sandbox/sandboxPage');
  expect(() => new Function(checkPageScript('r1', '<p>hi</p>'))).not.toThrow();
});

/** A Python run shows its page in the hidden host, and the printed output comes back as the result. The WebView is the device boundary. */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { PythonSandboxHost } from '../../../src/components/PythonSandboxHost';
import { pythonSandbox, parsePythonMessage } from '../../../src/services/sandbox/pythonSandbox';

let lastProps: any = null;
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: any) => { lastProps = props; return <View testID="python-page" />; },
  };
});

it('runs a program through the page and returns what it printed', async () => {
  render(<PythonSandboxHost />);
  let pending!: Promise<{ ok: boolean; output: string; error?: string }>;
  act(() => { pending = pythonSandbox.run('print(2 + 2)'); });

  await waitFor(() => expect(lastProps?.source).toBeTruthy());
  const requestId = lastProps.source.html.match(/var REQ = "([^"]+)"/)[1];
  expect(lastProps.source.html).toContain('runPythonAsync');
  // The model's program cannot move the page to another address or open a window to send data out.
  expect(lastProps.setSupportMultipleWindows).toBe(false);
  expect(lastProps.onShouldStartLoadWithRequest({ url: 'https://example.com/?data=1' })).toBe(false);
  expect(lastProps.onShouldStartLoadWithRequest({ url: 'about:blank' })).toBe(true);
  expect(lastProps.source.html).toContain("connect-src https://cdn.jsdelivr.net");
  act(() => {
    lastProps.onMessage({ nativeEvent: { data: JSON.stringify({ atlas: 'python', kind: 'out', requestId, text: '4' }) } });
    lastProps.onMessage({ nativeEvent: { data: JSON.stringify({ atlas: 'python', kind: 'done', requestId, ok: true }) } });
  });

  await expect(pending).resolves.toEqual({ ok: true, output: '4', error: undefined });
});

it('ignores messages that are not from the Python page', () => {
  expect(parsePythonMessage('{"atlas":"sandbox","requestId":"s1"}')).toBeNull();
  expect(parsePythonMessage('not json')).toBeNull();
});

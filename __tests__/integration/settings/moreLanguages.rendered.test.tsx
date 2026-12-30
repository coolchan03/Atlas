/** More languages in the code sandbox: compiled ones only after the person turns online compilers on, the rest on the device. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { CodeSandboxScreen } from '../../../src/screens/CodeSandboxScreen';
import { SandboxBackendScreen } from '../../../src/settings/SandboxBackendScreen';
import { runSandboxTool } from '../../../src/services/sandbox/sandboxTools';
import { pythonSandbox } from '../../../src/services/sandbox/pythonSandbox';
import { useSandboxBackends } from '../../../src/services/sandbox/sandboxBackends';
import { CodeTab } from '../../../src/hypothesis/ui/CodeTab';
import { useHypothesisStore } from '../../../src/hypothesis/store';

const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; useSandboxBackends.setState({ onlineCompilers: false }); });

it('sends a Java program nowhere until online compilers are on, then compiles and runs it there', async () => {
  const sent: any[] = [];
  global.fetch = (async (url: string, init: { body: string }) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ code: 0, didExecute: true, stdout: [{ text: 'hi 42' }], stderr: [] }) };
  }) as never;

  expect(await runSandboxTool({ code: 'public class Main {}', language: 'java' })).toContain('Online compilers are off');
  expect(await runSandboxTool({ code: 'fn main() {}', language: 'rust' })).toContain('Not run.');
  expect(sent).toHaveLength(0);

  const settings = render(<SandboxBackendScreen />);
  fireEvent(settings.getByTestId('sandbox-online'), 'valueChange', true);

  expect(await runSandboxTool({ code: 'public class Main {}', language: 'java', input: '21' })).toBe('hi 42');
  expect(sent[0].url).toContain('godbolt.org');
  expect(sent[0].body.source).toBe('class Main {}');
  expect(sent[0].body.options.executeParameters.stdin).toBe('21');

  const view = render(<CodeSandboxScreen />);
  fireEvent.press(await view.findByTestId('code-sandbox-lang-rust'));
  fireEvent.press(view.getByTestId('code-sandbox-run'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-output')).toBeTruthy());
  expect(sent[1].body.lang).toBe('rust');
});

it('runs R on the device in its own engine page', async () => {
  let page = '';
  const off = pythonSandbox.subscribe((request) => {
    if (!request) return;
    page = request.html;
    setTimeout(() => {
      pythonSandbox.receive(JSON.stringify({ atlas: 'python', kind: 'out', requestId: request.id, text: '[1] 4' }));
      pythonSandbox.receive(JSON.stringify({ atlas: 'python', kind: 'done', requestId: request.id, ok: true }));
    }, 0);
  });
  expect(await runSandboxTool({ code: 'mean(c(1,2,3,4,10))', language: 'r' })).toBe('[1] 4');
  off();
  expect(page).toContain('webr@');
  const view = render(<CodeSandboxScreen />);
  expect(await view.findByTestId('code-sandbox-lang-r')).toBeTruthy();
  expect(view.queryByTestId('code-sandbox-lang-rust')).toBeNull();
});

it('runs R on the data in Statistics and Hypothesis Lab', async () => {
  useHypothesisStore.getState().importDataset({ text: 'x,y\n1,2\n3,4' });
  let page = '';
  const off = pythonSandbox.subscribe((request) => {
    if (!request) return;
    page = request.html;
    setTimeout(() => {
      pythonSandbox.receive(JSON.stringify({ atlas: 'python', kind: 'out', requestId: request.id, text: 'x y' }));
      pythonSandbox.receive(JSON.stringify({ atlas: 'python', kind: 'done', requestId: request.id, ok: true }));
    }, 0);
  });
  const view = render(<CodeTab />);
  fireEvent.press(view.getByTestId('hypothesis-code-r'));
  expect(view.getByTestId('hypothesis-code-text').props.value).toContain('read.csv(text = input)');
  fireEvent.press(view.getByTestId('hypothesis-code-run'));
  await waitFor(() => expect(view.getByTestId('hypothesis-code-output').props.children).toBe('x y'));
  off();
  expect(page).toContain('x,y');
});

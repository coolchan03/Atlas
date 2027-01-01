/**
 * Code sandbox screen: only installed runtimes are offered, Docker and SSH are explained as Windows-only,
 * run/test/stop works with input, paste and import fill the editor, and saved snippets load and delete locally.
 */
import React from 'react';
import { Clipboard } from 'react-native';
import RNFS from 'react-native-fs';
import { pick } from '@react-native-documents/picker';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockRunProgram = jest.fn();
const mockStop = jest.fn();
const mockStatus = jest.fn();
const mockRunSuite = jest.fn();
const mockGo = jest.fn();

jest.mock('../../../src/services/sandbox/playgroundRunner', () => ({
  runPlaygroundProgram: (...args: unknown[]) => mockRunProgram(...args),
  stopPlayground: () => mockStop(),
}));
jest.mock('../../../src/services/sandbox/runtimeStatus', () => {
  const actual = jest.requireActual('../../../src/services/sandbox/runtimeStatus');
  return { ...actual, getSandboxRuntimeStatus: () => mockStatus() };
});
jest.mock('../../../src/services/sandbox/sandboxTools', () => ({
  runSavedSuite: (name: string) => mockRunSuite(name),
}));
jest.mock('../../../src/shell/destinations', () => ({ go: (...args: unknown[]) => mockGo(...args) }));

import { CodeSandboxScreen } from '../../../src/screens/CodeSandboxScreen';
import { saveSnippet, listSnippets } from '../../../src/services/sandbox/snippets';
import { useTestSuites } from '../../../src/services/sandbox/testSuites';

const NO_ENGINES = { javascript: true, python: false, typescript: false };
const ALL_ENGINES = { javascript: true, python: true, typescript: true };

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useTestSuites.setState({ suites: {} });
  mockStatus.mockResolvedValue(NO_ENGINES);
});

afterEach(() => { jest.restoreAllMocks(); });

it('offers only JavaScript by default and explains missing engines and Windows-only sandboxes', async () => {
  const view = render(<CodeSandboxScreen />);
  await waitFor(() => expect(view.getByTestId('code-sandbox-lang-javascript')).toBeTruthy());
  expect(view.queryByTestId('code-sandbox-lang-python')).toBeNull();
  expect(view.queryByTestId('code-sandbox-lang-typescript')).toBeNull();
  expect(view.getByTestId('code-sandbox-runtimes-missing').props.children).toContain('Python and TypeScript are not installed');
  expect(view.getByTestId('code-sandbox-windows-note').props.children).toContain('Docker and SSH sandboxes are Windows desktop features');
  expect(view.queryByText('Python')).toBeNull();
  expect(view.queryByText('Docker')).toBeNull();
  fireEvent.press(view.getByTestId('code-sandbox-runtime-link'));
  expect(mockGo).toHaveBeenCalledWith('SandboxBackend');
});

it('offers Python and TypeScript only when installed, then runs the chosen language with input', async () => {
  mockStatus.mockResolvedValue(ALL_ENGINES);
  mockRunProgram.mockResolvedValue({ ok: true, output: '4' });
  const view = render(<CodeSandboxScreen />);
  await waitFor(() => expect(view.getByTestId('code-sandbox-lang-python')).toBeTruthy());
  expect(view.getByTestId('code-sandbox-lang-typescript')).toBeTruthy();
  expect(view.queryByTestId('code-sandbox-runtimes-missing')).toBeNull();
  fireEvent.press(view.getByTestId('code-sandbox-lang-python'));
  expect(view.getByTestId('code-sandbox-lang-python').props.accessibilityState.selected).toBe(true);
  fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'print(len(input()))');
  fireEvent.changeText(view.getByTestId('code-sandbox-stdin'), 'abc');
  fireEvent.press(view.getByTestId('code-sandbox-run'));
  await waitFor(() => expect(mockRunProgram).toHaveBeenCalledWith('python', 'print(len(input()))', 'abc'));
  await waitFor(() => expect(view.getByText('4')).toBeTruthy());
  expect(view.getByTestId('code-sandbox-output')).toBeTruthy();

  mockRunProgram.mockResolvedValueOnce({ ok: false, output: '', error: 'Error: boom' });
  fireEvent.press(view.getByTestId('code-sandbox-run'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-error')).toBeTruthy());
  expect(view.getByText('Error: boom')).toBeTruthy();
  fireEvent.press(view.getByTestId('code-sandbox-clear'));
  expect(view.queryByTestId('code-sandbox-error')).toBeNull();
  expect(view.queryByTestId('code-sandbox-output')).toBeNull();
});

it('stops a run in progress from the Stop button', async () => {
  let finish!: (value: { ok: boolean; output: string; error?: string }) => void;
  mockRunProgram.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const view = render(<CodeSandboxScreen />);
  expect(view.getByTestId('code-sandbox-stop').props.accessibilityState.disabled).toBe(true);
  fireEvent.press(view.getByTestId('code-sandbox-run'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-stop').props.accessibilityState.disabled).toBe(false));
  fireEvent.press(view.getByTestId('code-sandbox-stop'));
  expect(mockStop).toHaveBeenCalledTimes(1);
  await act(async () => { finish({ ok: false, output: '', error: 'The person stopped the agent.' }); });
  await waitFor(() => expect(view.getByTestId('code-sandbox-error')).toBeTruthy());
});

it('pastes from the clipboard and imports a text file into the editor', async () => {
  jest.spyOn(Clipboard, 'getString').mockResolvedValue('console.log("pasted")');
  (pick as jest.Mock).mockResolvedValue([{ uri: 'file:///tmp/hello.js', size: 20 }]);
  (RNFS.readFile as jest.Mock).mockResolvedValue('console.log("imported")');
  const view = render(<CodeSandboxScreen />);
  fireEvent.press(view.getByTestId('code-sandbox-paste'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-input').props.value).toBe('console.log("pasted")'));
  fireEvent.press(view.getByTestId('code-sandbox-import'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-input').props.value).toBe('console.log("imported")'));
  expect(RNFS.readFile).toHaveBeenCalledWith('/tmp/hello.js', 'utf8');
});

it('saves snippets locally, loads them with their input, refuses a blank name and deletes them', async () => {
  const view = render(<CodeSandboxScreen />);
  await waitFor(() => expect(view.getByTestId('code-sandbox-snippets-empty')).toBeTruthy());
  fireEvent.press(view.getByTestId('code-sandbox-snippet-save'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-snippet-notice').props.children).toBe('Give the snippet a name.'));

  fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'console.log(7)');
  fireEvent.changeText(view.getByTestId('code-sandbox-stdin'), 'abc');
  fireEvent.changeText(view.getByTestId('code-sandbox-snippet-name'), 'Seven');
  fireEvent.press(view.getByTestId('code-sandbox-snippet-save'));
  await waitFor(() => expect(view.getByText('Seven')).toBeTruthy());
  expect(view.getByTestId('code-sandbox-snippet-notice').props.children).toContain('Saved "Seven"');
  const saved = await listSnippets();
  expect(saved).toHaveLength(1);
  const id = saved[0].id;

  fireEvent.changeText(view.getByTestId('code-sandbox-input'), 'changed');
  fireEvent.changeText(view.getByTestId('code-sandbox-stdin'), 'other');
  fireEvent.press(view.getByTestId(`code-sandbox-snippet-load-${id}`));
  expect(view.getByTestId('code-sandbox-input').props.value).toBe('console.log(7)');
  expect(view.getByTestId('code-sandbox-stdin').props.value).toBe('abc');
  expect(view.getByTestId('code-sandbox-snippet-notice').props.children).toBe('Loaded "Seven".');

  fireEvent.press(view.getByTestId(`code-sandbox-snippet-delete-${id}`));
  await waitFor(() => expect(view.getByTestId('code-sandbox-snippets-empty')).toBeTruthy());
  expect(await listSnippets()).toEqual([]);
});

it('loads a saved Python snippet as JavaScript with a clear note when Python is not installed', async () => {
  await saveSnippet({ name: 'Py', language: 'python', code: 'print(1)', now: 1000 });
  const view = render(<CodeSandboxScreen />);
  const saved = await listSnippets();
  await waitFor(() => expect(view.getByTestId(`code-sandbox-snippet-load-${saved[0].id}`)).toBeTruthy());
  fireEvent.press(view.getByTestId(`code-sandbox-snippet-load-${saved[0].id}`));
  expect(view.getByTestId('code-sandbox-input').props.value).toBe('print(1)');
  expect(view.getByTestId('code-sandbox-snippet-notice').props.children).toContain('as JavaScript because python is not installed');
  expect(view.getByTestId('code-sandbox-lang-javascript').props.accessibilityState.selected).toBe(true);
});

it('lists saved test suites and runs one through the sandbox', async () => {
  useTestSuites.setState({ suites: { 'Math basics': [{ name: 'adds', code: 'assertEqual(1 + 1, 2)', input: '' }] } });
  mockRunSuite.mockResolvedValue('PASS adds\n1 of 1 passed.');
  const view = render(<CodeSandboxScreen />);
  await waitFor(() => expect(view.getByTestId('code-sandbox-suite-Math basics')).toBeTruthy());
  fireEvent.press(view.getByTestId('code-sandbox-suite-run-Math basics'));
  await waitFor(() => expect(mockRunSuite).toHaveBeenCalledWith('Math basics'));
  await waitFor(() => expect(view.getByText('PASS adds\n1 of 1 passed.')).toBeTruthy());
});

it('shows a clear alert when runtime detection fails', async () => {
  mockStatus.mockRejectedValueOnce(new Error('runtime lookup failed'));
  const view = render(<CodeSandboxScreen />);
  await waitFor(() => expect(view.getByTestId('code-sandbox-runtime-error')).toBeTruthy());
  expect(view.getByTestId('code-sandbox-runtime-error').props.accessibilityRole).toBe('alert');
  expect(view.getByTestId('code-sandbox-runtime-error').props.children).toBe('Could not check the sandbox runtimes on this device.');
});

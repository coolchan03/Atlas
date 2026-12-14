/** The live command view: output shows as it arrives, Stop ends the command, and the allowed folders reach the desktop shell. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { LiveShellCard, endText } from '../../../src/coding/LiveShellCard';
import { ShellModeSection } from '../../../src/coding/ShellModeSection';
import { runShellCommand } from '../../../src/services/tools/shellTool';
import { useLiveShell } from '../../../src/services/tools/liveShell';
import { cleanFolders, DEFAULT_ALLOWED, useShellPolicy } from '../../../src/services/tools/shellPolicy';

type DataCb = (id: string, chunk: string) => void;
let onData: DataCb | null;
let finish: ((reply: unknown) => void) | null;
const start = jest.fn((_req: Record<string, unknown>) => new Promise((resolve) => { finish = resolve; }));
const stop = jest.fn(async (_id: string) => { finish?.({ code: 1, output: 'part', stopped: true }); return true; });

beforeEach(() => {
  onData = null; finish = null; start.mockClear(); stop.mockClear();
  (globalThis as { atlasHost?: unknown }).atlasHost = { shell: { run: jest.fn(), start, stop, onData: (cb: DataCb) => { onData = cb; return () => { onData = null; }; } } };
  useShellPolicy.setState({ mode: 'ask', allowed: DEFAULT_ALLOWED, folders: ['C:\\work'] });
  useLiveShell.setState({ current: null });
});
afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('streams output into the card, stops the command, and reports the stop', async () => {
  const screen = render(<LiveShellCard />);
  expect(screen.queryByTestId('live-shell')).toBeNull();
  let reply: Promise<string> = Promise.resolve('');
  await act(async () => { reply = runShellCommand('npm test', 'C:\\work\\app'); });
  const req = start.mock.calls[0][0];
  expect(req).toMatchObject({ command: 'npm test', cwd: 'C:\\work\\app', folders: ['C:\\work'], enabled: true, approved: true });
  act(() => { onData?.(String(req.id), 'PASS one\n'); onData?.('other', 'not mine'); });
  expect(screen.getByTestId('live-shell-output').props.children).toBe('PASS one\n');
  expect(screen.getByTestId('live-shell-state').props.children).toBe('Running');
  await act(async () => { fireEvent.press(screen.getByTestId('live-shell-stop')); });
  expect(stop).toHaveBeenCalledWith(req.id);
  await expect(reply).resolves.toMatch(/^The person stopped the command\./);
  expect(screen.getByTestId('live-shell-state').props.children).toBe('Stopped');
  expect(onData).toBeNull();
  fireEvent.press(screen.getByTestId('live-shell-close'));
  expect(screen.queryByTestId('live-shell')).toBeNull();
});

it('words how a command ended and cleans the folder list', () => {
  expect(endText({ running: false, code: 0 })).toBe('Finished');
  expect(endText({ running: false, code: 2 })).toBe('Ended with exit code 2');
  expect(cleanFolders([' C:\\a\\ ', '', 'C:\\a', 'D:/b/'])).toEqual(['C:\\a', 'D:/b']);
});

it('saves the allowed folders from Coding rules', () => {
  const screen = render(<ShellModeSection />);
  fireEvent.changeText(screen.getByTestId('shell-folders'), 'C:\\one\n\nC:\\two\\');
  fireEvent.press(screen.getByTestId('shell-folders-save'));
  expect(useShellPolicy.getState().folders).toEqual(['C:\\one', 'C:\\two']);
});

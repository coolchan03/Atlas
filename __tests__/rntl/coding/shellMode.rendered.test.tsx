/**
 * Shell modes on the Windows app: the person picks Off, Ask, Allow list or Full on Coding rules, and the shell tool obeys it. Fakes only the
 * desktop host the app talks to.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ShellModeSection } from '../../../src/coding/ShellModeSection';
import { runShellCommand } from '../../../src/services/tools/shellTool';
import { DEFAULT_ALLOWED, decideShell, useShellPolicy } from '../../../src/services/tools/shellPolicy';

const run = jest.fn(async () => ({ code: 0, output: 'ok' }));

beforeEach(() => {
  run.mockClear();
  (globalThis as { atlasHost?: unknown }).atlasHost = { shell: { run } };
  useShellPolicy.setState({ mode: 'ask', allowed: DEFAULT_ALLOWED });
});
afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('shows nothing outside the Windows app', () => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  expect(render(<ShellModeSection />).queryByTestId('shell-mode')).toBeNull();
});

it('refuses every command when set to Off, and runs them when set back to Ask', async () => {
  const screen = render(<ShellModeSection />);
  fireEvent.press(screen.getByTestId('shell-mode-deny'));
  expect(screen.getByTestId('shell-mode-meta').props.children).toBe('No command runs.');
  expect(await runShellCommand('git status')).toContain('Shell commands are turned off');
  expect(run).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId('shell-mode-ask'));
  expect(await runShellCommand('git status')).toContain('Exit code 0');
  expect(run).toHaveBeenCalledTimes(1);
});

it('in Allow list mode runs listed programs only, takes an edited list, and refuses chaining', async () => {
  const screen = render(<ShellModeSection />);
  fireEvent.press(screen.getByTestId('shell-mode-allowlist'));

  expect(await runShellCommand('npm test')).toContain('Exit code 0');
  expect(await runShellCommand('curl http://example.com')).toContain('"curl" is not on the allow list');
  expect(await runShellCommand('git status; curl http://example.com')).toContain('"curl" is not on the allow list');
  expect(await runShellCommand('git log $(curl x)')).toContain('does not run commands that chain');
  expect(run).toHaveBeenCalledTimes(1);

  fireEvent.changeText(screen.getByTestId('shell-allow-list'), 'curl, Git');
  fireEvent.press(screen.getByTestId('shell-allow-save'));
  expect(useShellPolicy.getState().allowed).toEqual(['curl', 'git']);
  expect(await runShellCommand('curl http://example.com')).toContain('Exit code 0');
});

it('says when a command reached the time limit and kept its output', async () => {
  run.mockResolvedValueOnce({ code: -1, output: 'partial build output', timedOut: true } as never);
  const reply = await runShellCommand('npm run build');
  expect(reply).toContain('reached the time limit');
  expect(reply).toContain('partial build output');
  expect(reply).not.toContain('Time limit');
});

it('Full mode allows any command, and the rules are the same for a plain program name with .exe', () => {
  expect(decideShell('full', [], 'anything at all')).toEqual({ allowed: true });
  expect(decideShell('allowlist', ['git'], 'git.exe status')).toEqual({ allowed: true });
  expect(decideShell('allowlist', ['git'], 'git status > out.txt')).toMatchObject({ allowed: false });
});

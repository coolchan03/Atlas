import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { CodingRulesScreen } from '../../src/coding/CodingRulesScreen';
import { folderForCommand, useWorkFolder } from '../../src/coding/workFolder';
import { runShellCommand } from '../../src/services/tools/shellTool';

const g = globalThis as { atlasHost?: unknown };
afterEach(() => { delete g.atlasHost; useWorkFolder.setState({ folder: '' }); });

it('is hidden outside the Windows app', () => {
  const screen = render(<CodingRulesScreen />);
  expect(screen.queryByTestId('work-folder')).toBeNull();
});

it('lets the person choose a folder, then runs shell commands there unless a call names another', async () => {
  const run = jest.fn().mockResolvedValue({ code: 0, output: 'ok' });
  g.atlasHost = { pickFolder: async () => 'C:\\code\\shop', shell: { run } };
  const screen = render(<CodingRulesScreen />);
  expect(screen.getByTestId('work-folder-path').props.children).toMatch(/None chosen/);

  fireEvent.press(screen.getByTestId('work-folder-choose'));
  await waitFor(() => expect(screen.getByTestId('work-folder-path').props.children).toBe('C:\\code\\shop'));

  await runShellCommand('npm test');
  expect(run.mock.calls[0][0].cwd).toBe('C:\\code\\shop');
  await runShellCommand('git status', 'D:\\other');
  expect(run.mock.calls[1][0].cwd).toBe('D:\\other');

  fireEvent.press(screen.getByTestId('work-folder-clear'));
  expect(folderForCommand()).toBeUndefined();
});

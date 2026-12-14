import React from 'react';
import RNFS from 'react-native-fs';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { DependencyApprovalCard } from '../../src/coding/DependencyApprovalCard';
import * as DT from '../../src/atlasTools/deviceTools';

jest.mock('../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn(), writeApprovedFile: jest.fn(), readWholeText: jest.fn() }));

const FILE = `${RNFS.DocumentDirectoryPath}/atlas-coding/held-changes.json`;

it('shows the changes held before a restart, and approves or drops each one', async () => {
  // What the app stored before it was closed: two drafts waiting for a yes.
  const disk = new Map<string, string>([[FILE, JSON.stringify([
    { id: 'held-1', reasons: ['adds left-pad (package.json)'], files: [{ path: 'package.json', content: '{"dependencies":{"left-pad":"1"}}', summary: '' }] },
    { id: 'held-2', reasons: ['changes the lockfile package-lock.json'], files: [{ path: 'package-lock.json', content: '{}', summary: '' }] },
  ])]]);
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => disk.has(p));
  (RNFS.readFile as jest.Mock).mockImplementation(async (p: string) => disk.get(p) ?? '');
  (RNFS.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { disk.set(p, c); });
  (DT.writeApprovedFile as jest.Mock).mockResolvedValue('Wrote');

  const screen = render(<DependencyApprovalCard />);
  await waitFor(() => expect(screen.getByText('adds left-pad (package.json)')).toBeTruthy());
  expect(screen.getByText('changes the lockfile package-lock.json')).toBeTruthy();

  fireEvent.press(screen.getByTestId('held-approve-held-1'));
  await waitFor(() => expect(screen.queryByTestId('held-held-1')).toBeNull());
  expect(DT.writeApprovedFile).toHaveBeenCalledWith('package.json', '{"dependencies":{"left-pad":"1"}}');

  fireEvent.press(screen.getByTestId('held-reject-held-2'));
  await waitFor(() => expect(screen.queryByTestId('held-held-2')).toBeNull());
  expect(DT.writeApprovedFile).toHaveBeenCalledTimes(1);
  expect(JSON.parse(disk.get(FILE) ?? '[]')).toEqual([]);
});

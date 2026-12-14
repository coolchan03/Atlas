import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { DependencyApprovalCard } from '../../src/coding/DependencyApprovalCard';
import { holdChangeStored } from '../../src/coding/heldChangesStore';
import * as DT from '../../src/atlasTools/deviceTools';

jest.mock('../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn(), writeApprovedFile: jest.fn(), readWholeText: jest.fn() }));

it('lists a held package change and writes its files only after the user approves', async () => {
  (DT.writeApprovedFile as jest.Mock).mockResolvedValue('ok');
  const change = await holdChangeStored(
    [{ path: 'package.json', content: '{"dependencies":{"left-pad":"1.3.0"}}', summary: 'adds left-pad' }],
    ['adds left-pad (package.json)'],
  );
  const screen = render(<DependencyApprovalCard />);

  expect(await screen.findByText('adds left-pad (package.json)')).toBeTruthy();
  expect(DT.writeApprovedFile).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId(`held-approve-${change.id}`));
  await waitFor(() => expect(DT.writeApprovedFile).toHaveBeenCalledWith('package.json', '{"dependencies":{"left-pad":"1.3.0"}}'));
});

it('shows a held change line by line, and one Approve writes every file of it without asking again', async () => {
  (DT.writeApprovedFile as jest.Mock).mockClear().mockResolvedValue('ok');
  (DT.writeFile as jest.Mock).mockClear();
  (DT.readWholeText as jest.Mock).mockImplementation(async (p: string) => (p === 'package.json' ? '{\n  "name": "shop"\n}\n' : null));
  const change = await holdChangeStored(
    [
      { path: 'package.json', content: '{\n  "name": "shop",\n  "dependencies": { "left-pad": "1.3.0" }\n}\n', summary: '' },
      { path: 'src/pad.ts', content: 'export const pad = 1;\n', summary: '' },
    ],
    ['adds left-pad (package.json)'],
  );
  const screen = render(<DependencyApprovalCard />);
  expect(await screen.findByText(/Approve writes all 2 files at once/)).toBeTruthy();

  fireEvent.press(screen.getByTestId(`held-show-${change.id}`));
  const diff = await screen.findByTestId(`held-diff-${change.id}`);
  expect(String(diff.props.children)).toContain('package.json: +2 -1');
  expect(String(diff.props.children)).toContain('src/pad.ts (new file): +1 -0');

  fireEvent.press(screen.getByTestId(`held-approve-${change.id}`));
  await waitFor(() => expect(DT.writeApprovedFile).toHaveBeenCalledTimes(2));
  expect(DT.writeFile).not.toHaveBeenCalled();
});

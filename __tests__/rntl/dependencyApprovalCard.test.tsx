import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { DependencyApprovalCard } from '../../src/coding/DependencyApprovalCard';
import { holdChangeStored } from '../../src/coding/heldChangesStore';
import * as DT from '../../src/atlasTools/deviceTools';

jest.mock('../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn() }));

it('lists a held package change and writes its files only after the user approves', async () => {
  (DT.writeFile as jest.Mock).mockResolvedValue('ok');
  const change = await holdChangeStored(
    [{ path: 'package.json', content: '{"dependencies":{"left-pad":"1.3.0"}}', summary: 'adds left-pad' }],
    ['adds left-pad (package.json)'],
  );
  const screen = render(<DependencyApprovalCard />);

  expect(await screen.findByText('adds left-pad (package.json)')).toBeTruthy();
  expect(DT.writeFile).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId(`held-approve-${change.id}`));
  await waitFor(() => expect(DT.writeFile).toHaveBeenCalledWith('package.json', '{"dependencies":{"left-pad":"1.3.0"}}', false));
});

/** Add-on removal failures stay visible and retryable instead of silently disappearing (audit finding 30). */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

jest.mock('../../../src/atlasTools/addons', () => ({
  ADDONS: [{ id: 'wiki', name: 'Wikipedia', what: 'Encyclopedia', dir: 'other', prefix: 'wikipedia_', approx: '1 GB' }],
  useAddonDownloads: (selector: (s: { progress: Record<string, number>; resolved: Record<string, unknown> }) => unknown) => selector({ progress: {}, resolved: {} }),
  downloadAddon: jest.fn(),
  cancelAddon: jest.fn(),
  deleteAddon: jest.fn(),
  installedAddonPath: jest.fn(),
  newerVersionOf: jest.fn(async () => null),
  resolveAddon: jest.fn(),
}));

import { AddonsSection } from '../../../src/components/AddonsSection';
const addons = require('../../../src/atlasTools/addons') as { deleteAddon: jest.Mock; installedAddonPath: jest.Mock };

it('keeps the installed row and reports a silent failure, then removes it on retry', async () => {
  let present = true;
  addons.installedAddonPath.mockImplementation(async () => (present ? '/mock/zim/wikipedia.zim' : null));
  addons.deleteAddon.mockResolvedValue(undefined);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons?: Array<{ text?: string; onPress?: () => void }>) => {
    buttons?.find((b) => b.text === 'Remove')?.onPress?.();
  }) as any);

  const screen = render(<AddonsSection />);
  await waitFor(() => expect(screen.getByText('Installed')).toBeTruthy());

  // deleteAddon resolves but the file is still on the device: keep the row and say why.
  fireEvent.press(screen.getByText('Installed'));
  await waitFor(() => expect(screen.getByTestId('addon-error-wiki')).toBeTruthy());
  expect(screen.getByTestId('addon-error-wiki')).toHaveTextContent(/still on this device/);
  expect(screen.getByTestId('addon-error-wiki')).toHaveTextContent(/kept so you can retry/);
  expect(screen.getByText('Installed')).toBeTruthy();
  expect(screen.getByTestId('addon-retry-wiki')).toBeTruthy();

  present = false;
  fireEvent.press(screen.getByTestId('addon-retry-wiki'));
  await waitFor(() => expect(screen.queryByTestId('addon-error-wiki')).toBeNull());
  await waitFor(() => expect(screen.getByText('Get')).toBeTruthy());
  expect(addons.deleteAddon).toHaveBeenCalledTimes(2);
  alert.mockRestore();
});

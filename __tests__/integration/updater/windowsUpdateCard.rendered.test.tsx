/**
 * End to end through the Windows update wiring: the shell bridge's update feed -> appUpdate service -> AppUpdateCard.
 * The card shows the real installed version, offers the update, and pressing install streams the shell's progress.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

jest.mock('../../../src/utils/appVersion', () => ({
  appVersionLabel: () => (globalThis as { __ATLAS_VERSION__?: string }).__ATLAS_VERSION__ ?? '0.0.0',
}));
jest.mock('../../../src/atlasTools/offGrid', () => ({ offGridOn: () => false }));

import { installDesktopUpdater } from '../../../src/services/windowsUpdaterHost';
import { AppUpdateCard } from '../../../src/components/settings/AppUpdateCard';

function installFakeWindowsHost() {
  let progressCb: ((f: number) => void) | undefined;
  const host = {
    kind: 'electron',
    platform: 'win32',
    version: '0.0.286',
    update: {
      check: jest.fn(async () => ({ available: true, version: '0.0.287', size: 236_000_000, notes: 'Faster loading' })),
      install: jest.fn(async () => { progressCb?.(0.6); return { started: true, restarting: true }; }),
      onProgress: jest.fn((cb: (f: number) => void) => { progressCb = cb; return () => { progressCb = undefined; }; }),
    },
  };
  const g = globalThis as { atlasHost?: unknown };
  g.atlasHost = host;
  installDesktopUpdater();
  return host;
}

const g = globalThis as { atlasHost?: unknown; __ATLAS_UPDATER__?: unknown; __ATLAS_VERSION__?: unknown };

afterEach(() => {
  delete g.atlasHost;
  delete g.__ATLAS_UPDATER__;
  delete g.__ATLAS_VERSION__;
});

it('shows the installed version, offers the Windows update, and installs it from inside the app', async () => {
  const host = installFakeWindowsHost();
  const view = render(<AppUpdateCard />);
  expect(view.getByText('This is version 0.0.286.')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('app-update-status').props.children).toBe('Atlantis 0.0.287 is available (236 MB).'));
  expect(host.update.check).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByTestId('app-update-install'));
  await waitFor(() => expect(host.update.install).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(host.update.onProgress).toHaveBeenCalled());
  expect(host.update.check).toHaveBeenCalledTimes(1);
});

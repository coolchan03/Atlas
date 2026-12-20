/** The Windows Cloned voices section: sets up the voice server once, starts it, and lists the voices it already has. */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { ClonedVoicesPanel } from '../../web/src/engines/tts/ClonedVoicesPanel';

const host = globalThis as { atlasHost?: unknown };
afterEach(() => { delete host.atlasHost; });

it('starts the server set up in the app data folder and shows voices it already has', async () => {
  const start = jest.fn().mockResolvedValue({ port: 8123 });
  const request = jest.fn().mockResolvedValue({ status: 200, json: [{ id: 'p1', name: 'Mum', voice_type: 'cloned' }] });
  const status = jest.fn().mockResolvedValue({ installed: true, running: false, installing: false, log: [] });
  host.atlasHost = { voice: { start, request, stop: jest.fn(), status } };
  const { getByTestId, findByText } = render(<ClonedVoicesPanel />);
  await waitFor(() => expect(status).toHaveBeenCalled());
  fireEvent.press(getByTestId('voicebox-start'));
  await waitFor(() => expect(start).toHaveBeenCalledWith(expect.objectContaining({ enabled: true })));
  expect(await findByText('Voice server is running.')).toBeTruthy();
  expect(await findByText(/Mum/)).toBeTruthy();
});

it('sets up the voice server from the panel when it is not installed', async () => {
  let installed = false;
  const install = jest.fn().mockImplementation(async () => { installed = true; return { installed: true, running: false, installing: false, log: [] }; });
  const status = jest.fn().mockImplementation(async () => ({ installed, running: false, installing: false, log: [] }));
  host.atlasHost = { voice: { start: jest.fn(), request: jest.fn().mockResolvedValue({ status: 200, json: [] }), stop: jest.fn(), install, status } };
  const { getByTestId, findByText, findByTestId, queryByTestId } = render(<ClonedVoicesPanel />);
  expect(await findByText(/not set up yet/)).toBeTruthy();
  fireEvent.press(getByTestId('voicebox-install'));
  await waitFor(() => expect(install).toHaveBeenCalled());
  expect(await findByTestId('voicebox-start')).toBeTruthy();
  expect(queryByTestId('voicebox-install')).toBeNull();
});

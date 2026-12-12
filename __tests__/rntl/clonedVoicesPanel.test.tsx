/** The Windows Cloned voices section: start the server from the saved program path and list the voices it already has. */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { ClonedVoicesPanel } from '../../web/src/engines/tts/ClonedVoicesPanel';

const host = globalThis as { atlasHost?: unknown };
afterEach(() => { delete host.atlasHost; });

it('starts the server from the typed path and shows voices it already has', async () => {
  const start = jest.fn().mockResolvedValue({ port: 8123 });
  const request = jest.fn().mockResolvedValue({ status: 200, json: [{ id: 'p1', name: 'Mum', voice_type: 'cloned' }] });
  host.atlasHost = { voice: { start, request, stop: jest.fn() } };
  const { getByTestId, findByText } = render(<ClonedVoicesPanel />);
  fireEvent.changeText(getByTestId('voicebox-program'), 'C:\\voice\\server.exe');
  fireEvent.press(getByTestId('voicebox-start'));
  await waitFor(() => expect(start).toHaveBeenCalledWith(expect.objectContaining({ command: 'C:\\voice\\server.exe', enabled: true })));
  expect(await findByText('Voice server is running.')).toBeTruthy();
  expect(await findByText(/Mum/)).toBeTruthy();
});

/**
 * OpenClaw settings: the person saves the computer's address and token, and Test connection explains what is wrong
 * when the gateway's chat endpoint is off. Only the network boundary (fetch) is replaced.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { OpenClawSettings } from '../../../src/components/settings/OpenClawSettings';

// The keychain is a device boundary: an in-memory stand-in that keeps what was saved.
const mockKeychain = new Map<string, string>();
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED: 'WhenUnlocked' },
  setGenericPassword: async (_u: string, password: string, opts: { service: string }) => { mockKeychain.set(opts.service, password); return true; },
  getGenericPassword: async (opts: { service: string }) => (mockKeychain.has(opts.service) ? { username: 'openclaw', password: mockKeychain.get(opts.service) } : false),
  resetGenericPassword: async (opts: { service: string }) => { mockKeychain.delete(opts.service); return true; },
}));

const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; mockKeychain.clear(); });

it('saves the address and token, then explains that the chat endpoint must be turned on', async () => {
  const screen = render(<OpenClawSettings />);
  fireEvent.changeText(screen.getByLabelText('OpenClaw address'), 'http://192.168.1.20:18789');
  fireEvent.changeText(screen.getByLabelText('OpenClaw token'), 'secret-token');
  fireEvent.press(screen.getByLabelText('Save OpenClaw settings'));
  await waitFor(() => expect(screen.getByTestId('openclaw-status').props.children).toBe('Saved.'));

  const seen: { url: string; auth: string | undefined }[] = [];
  global.fetch = (async (url: string, init?: { headers?: Record<string, string> }) => {
    seen.push({ url, auth: init?.headers?.Authorization });
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;

  fireEvent.press(screen.getByLabelText('Test OpenClaw connection'));
  await waitFor(() => expect(screen.getByTestId('openclaw-status').props.children).toMatch(/gateway\.http\.endpoints\.chatCompletions\.enabled/));
  expect(seen[0].url).toBe('http://192.168.1.20:18789/v1/chat/completions');
  expect(seen[0].auth).toBe('Bearer secret-token');
  expect(mockKeychain.get('ai.offgridmobile.openclaw')).toBe('secret-token');
});

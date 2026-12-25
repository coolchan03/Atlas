/**
 * Chat channels settings screen: every label uses theme colors in dark and light themes, a saved token can be
 * kept while other settings change, a blank first token cannot enable a channel, and removing a token needs
 * confirmation and turns the channel off.
 */
import React from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Keychain from 'react-native-keychain';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

import { ChannelsScreen } from '../../../src/messaging/channels/ChannelsScreen';
import { useChannels } from '../../../src/messaging/channels/store';
import { channelSecretService, hasChannelSecret } from '../../../src/messaging/channels/secrets';
import { useAppStore } from '../../../src/stores/appStore';
import { getTheme } from '../../../src/theme';

const TOKEN = 'discord.bot-secret-token-abcdefghijklmnopqrstuvwxyz';
const vault: Record<string, string> = {};
const keychain = Keychain as unknown as {
  setGenericPassword: jest.Mock; getGenericPassword: jest.Mock; resetGenericPassword: jest.Mock;
};
const emptyEntry = () => ({ enabled: false, target: '', account: '', allowed: [], cursor: '', status: '' });

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(vault).forEach((key) => delete vault[key]);
  keychain.setGenericPassword.mockImplementation(async (_user: string, password: string, opts: { service: string }) => {
    vault[opts.service] = password;
    return true;
  });
  keychain.getGenericPassword.mockImplementation(async (opts: { service: string }) => {
    const password = vault[opts.service];
    return password ? { username: 'channel', password, service: opts.service } : false;
  });
  keychain.resetGenericPassword.mockImplementation(async (opts: { service: string }) => {
    delete vault[opts.service];
    return true;
  });
  useChannels.setState({
    answer: true, secretVersion: 0,
    entries: { discord: emptyEntry(), slack: emptyEntry(), whatsapp: emptyEntry(), signal: emptyEntry() },
  });
  useAppStore.setState({ themeMode: 'dark' });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** Every visible text node must carry an explicit theme color, never the platform default. */
function expectAllTextColored(view: ReturnType<typeof render>, expected: string[]) {
  const texts = view.UNSAFE_getAllByType(Text);
  expect(texts.length).toBeGreaterThan(10);
  for (const node of texts) {
    const color = StyleSheet.flatten(node.props.style)?.color;
    expect(typeof color).toBe('string');
    expect(expected).toContain(color);
  }
}

it('uses theme text colors and card surfaces for every label in dark and light themes', () => {
  const dark = getTheme('dark').colors;
  const darkView = render(<ChannelsScreen />);
  expectAllTextColored(darkView, [dark.text, dark.textSecondary, dark.textMuted, dark.primary, dark.error, dark.success]);
  expect(StyleSheet.flatten(darkView.getByTestId('channel-discord-title').props.style).color).toBe(dark.text);
  expect(StyleSheet.flatten(darkView.getByTestId('channel-discord-description').props.style).color).toBe(dark.textSecondary);
  expect(StyleSheet.flatten(darkView.getByTestId('channel-discord-target-hint').props.style).color).toBe(dark.textSecondary);
  expect(StyleSheet.flatten(darkView.getByTestId('channel-card-discord').props.style).backgroundColor).toBe(dark.surface);

  const light = getTheme('light').colors;
  act(() => { useAppStore.setState({ themeMode: 'light' }); });
  expectAllTextColored(darkView, [light.text, light.textSecondary, light.textMuted, light.primary, light.error, light.success]);
  expect(StyleSheet.flatten(darkView.getByTestId('channel-discord-title').props.style).color).toBe(light.text);
  expect(StyleSheet.flatten(darkView.getByTestId('channel-card-discord').props.style).backgroundColor).toBe(light.surface);
});

it('saves a new token once and keeps it when later changes leave the token box blank', async () => {
  const view = render(<ChannelsScreen />);
  await waitFor(() => expect(view.getByTestId('channel-discord-secret-status').props.children).toBe('No saved token yet.'));

  fireEvent.changeText(view.getByTestId('channel-discord-target'), '12345');
  fireEvent.changeText(view.getByTestId('channel-discord-secret'), TOKEN);
  fireEvent.press(view.getByTestId('channel-discord-save'));
  await waitFor(() => expect(view.getByTestId('channel-discord-note').props.children).toBe('Saved. The new token is stored securely.'));
  expect(vault[channelSecretService('discord')]).toBe(TOKEN);
  expect(keychain.setGenericPassword).toHaveBeenCalledTimes(1);
  expect(view.getByTestId('channel-discord-secret-status').props.children).toMatch(/A token is saved securely/);
  expect(view.getByTestId('channel-discord-remove-secret')).toBeTruthy();
  expect(view.queryByText(TOKEN)).toBeNull();

  // Change the allowlist without typing the token again. The stored token must stay untouched.
  fireEvent.changeText(view.getByTestId('channel-discord-allowed'), '999, 888');
  fireEvent.press(view.getByTestId('channel-discord-save'));
  await waitFor(() => expect(view.getByTestId('channel-discord-note').props.children).toBe('Saved.'));
  expect(vault[channelSecretService('discord')]).toBe(TOKEN);
  expect(keychain.setGenericPassword).toHaveBeenCalledTimes(1);
  expect(useChannels.getState().entries.discord).toMatchObject({ target: '12345', allowed: ['999', '888'] });
  expect(useChannels.getState().entries.discord.enabled).toBe(false);
  expect(view.getByTestId('channel-discord-secret-status').props.children).toMatch(/A token is saved securely/);
});

it('refuses to enable a channel with no token, and enables it with a saved token', async () => {
  const view = render(<ChannelsScreen />);
  await waitFor(() => expect(view.getByTestId('channel-discord-secret-status').props.children).toBe('No saved token yet.'));

  fireEvent.changeText(view.getByTestId('channel-discord-target'), '12345');
  fireEvent(view.getByTestId('channel-discord-enabled'), 'valueChange', true);
  await waitFor(() => expect(view.getByTestId('channel-discord-note').props.children).toMatch(/Paste the Discord bot token/));
  expect(useChannels.getState().entries.discord.enabled).toBe(false);
  expect(vault[channelSecretService('discord')]).toBeUndefined();

  await act(async () => { vault[channelSecretService('discord')] = TOKEN; });
  // A fresh screen sees the stored token without ever showing it.
  view.unmount();
  const again = render(<ChannelsScreen />);
  await waitFor(() => expect(again.getByTestId('channel-discord-secret-status').props.children).toMatch(/A token is saved securely/));
  fireEvent.changeText(again.getByTestId('channel-discord-target'), '12345');
  fireEvent(again.getByTestId('channel-discord-enabled'), 'valueChange', true);
  await waitFor(() => expect(again.getByTestId('channel-discord-note').props.children).toBe('Saved. This channel is on.'));
  expect(useChannels.getState().entries.discord.enabled).toBe(true);
  expect(again.queryByText(TOKEN)).toBeNull();
});

it('removes a saved token only after confirmation and turns the channel off', async () => {
  vault[channelSecretService('discord')] = TOKEN;
  useChannels.setState({ entries: { ...useChannels.getState().entries, discord: { ...emptyEntry(), enabled: true, target: '12345' } } });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<ChannelsScreen />);
  await waitFor(() => expect(view.getByTestId('channel-discord-remove-secret')).toBeTruthy());

  fireEvent.press(view.getByTestId('channel-discord-remove-secret'));
  expect(alert).toHaveBeenCalledWith('Remove saved token?', expect.stringContaining('Discord'), expect.any(Array));
  expect(vault[channelSecretService('discord')]).toBe(TOKEN);
  expect(useChannels.getState().entries.discord.enabled).toBe(true);

  const buttons = alert.mock.calls[0][2] as Array<{ text?: string; style?: string; onPress?: () => void }>;
  const remove = buttons.find((button) => button.text === 'Remove');
  expect(remove?.style).toBe('destructive');
  await act(async () => { remove?.onPress?.(); });

  await waitFor(() => expect(view.getByTestId('channel-discord-note').props.children).toMatch(/Saved token removed/));
  expect(vault[channelSecretService('discord')]).toBeUndefined();
  await expect(hasChannelSecret('discord')).resolves.toBe(false);
  expect(useChannels.getState().entries.discord.enabled).toBe(false);
  expect(view.queryByTestId('channel-discord-remove-secret')).toBeNull();
  expect(view.getByTestId('channel-discord-secret-status').props.children).toBe('No saved token yet.');
  expect(view.queryByText(TOKEN)).toBeNull();
});

/** The catalog panel is self-contained, accessible and reports configured and not-connected states without lying. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ConnectorCatalogPanel, type ChannelSummary, type ConnectorSummary } from '../../../src/components/connectors/ConnectorCatalogPanel';

it('shows every channel and connector as not connected when no live summaries are passed', () => {
  const view = render(<ConnectorCatalogPanel />);
  expect(view.getByTestId('connector-catalog-panel')).toBeTruthy();
  expect(view.getByText('Channels and connectors')).toBeTruthy();
  for (const kind of ['slack', 'discord', 'whatsapp', 'signal', 'teams', 'email']) {
    expect(view.getByTestId(`channel-row-${kind}`)).toBeTruthy();
    expect(view.getByTestId(`channel-status-${kind}`)).toHaveTextContent('Not connected');
  }
  for (const id of ['google', 'microsoft', 'slack', 'notion', 'jira', 'linear', 'github', 'gitlab']) {
    expect(view.getByTestId(`connector-row-${id}`)).toBeTruthy();
    expect(view.getByTestId(`connector-status-${id}`)).toHaveTextContent('Not connected');
  }
  expect(view.getByTestId('connector-permissions-google')).toHaveTextContent(/^Permissions:/);
  expect(view.queryByTestId('connector-catalog-refresh')).toBeNull();
});

it('shows configured channels and connectors, health, permissions and calls the supplied actions', () => {
  const channels: ChannelSummary[] = [
    { kind: 'slack', label: 'Team Slack', configured: true, enabled: true, permissions: ['receive', 'send'], allowedUserCount: 2, allowedChannelCount: 1, health: { state: 'ready', detail: 'Slack token and signing secret are saved.' } },
    { kind: 'discord', configured: true, enabled: false, permissions: ['receive'], health: { state: 'needs-setup', detail: 'Discord bot token is missing.' } },
  ];
  const connectors: ConnectorSummary[] = [
    { id: 'google', connected: true, accountLabel: 'sam@example.com', grantedScopes: ['gmail.readonly'], health: { state: 'ready', detail: 'Connected.' } },
    { id: 'jira', connected: true, health: { state: 'error', detail: 'The connection expired. Sign in again.' } },
    { id: 'notion', connected: false },
  ];
  const onSelectChannel = jest.fn();
  const onSelectConnector = jest.fn();
  const onRefresh = jest.fn();
  const view = render(<ConnectorCatalogPanel channels={channels} connectors={connectors} onSelectChannel={onSelectChannel} onSelectConnector={onSelectConnector} onRefresh={onRefresh} />);

  expect(view.getByTestId('channel-status-slack')).toHaveTextContent('Ready');
  expect(view.getByTestId('channel-health-slack')).toHaveTextContent('Slack token and signing secret are saved.');
  expect(view.getByTestId('channel-row-slack').props.accessibilityLabel).toBe('Team Slack, Ready');
  expect(view.getByTestId('channel-permissions-slack')).toHaveTextContent('Permissions: receive, send');
  expect(view.getByTestId('channel-status-discord')).toHaveTextContent('Off');
  expect(view.getByTestId('channel-health-discord')).toHaveTextContent('Discord bot token is missing.');

  expect(view.getByTestId('connector-status-google')).toHaveTextContent('Ready');
  expect(view.getByTestId('connector-permissions-google')).toHaveTextContent('Permissions: gmail.readonly');
  expect(view.getByTestId('connector-health-jira')).toHaveTextContent('The connection expired. Sign in again.');
  expect(view.getByTestId('connector-status-jira')).toHaveTextContent('Error');
  expect(view.getByTestId('connector-status-notion')).toHaveTextContent('Not connected');

  fireEvent.press(view.getByTestId('channel-row-slack'));
  expect(onSelectChannel).toHaveBeenCalledWith('slack');
  fireEvent.press(view.getByTestId('connector-row-google'));
  expect(onSelectConnector).toHaveBeenCalledWith('google');
  fireEvent.press(view.getByTestId('connector-catalog-refresh'));
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

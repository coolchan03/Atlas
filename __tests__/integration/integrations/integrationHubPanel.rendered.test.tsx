/** The integration hub panel shows plugin trust, marketplace states and all six integration kinds with approvals. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { IntegrationHubPanel } from '../../../src/components/integrations/IntegrationHubPanel';
import { IntegrationHub } from '../../../src/integrations/hub/registry';
import type { InstalledPlugin } from '../../../src/plugins/types';
import { baseManifest, marketplaceEntry } from '../../unit/integrations/fixtures';

function approvedHub() {
  const hub = new IntegrationHub({ now: () => 1_800_000_000_000 });
  const inputs = [
    { kind: 'mcp' as const, id: 'notes-mcp', name: 'Notes MCP', config: { url: 'https://mcp.example.test' }, permissions: ['network', 'tools.invoke'] },
    { kind: 'a2a' as const, id: 'agent-a2a', name: 'Agent A2A', config: { endpoint: 'https://a2a.example.test' }, permissions: ['network'] },
    { kind: 'openapi' as const, id: 'notes-api', name: 'Notes API', config: { baseUrl: 'https://api.example.test' }, permissions: ['network'] },
    { kind: 'webhook' as const, id: 'hook', name: 'Note hook', config: { direction: 'outbound' as const, targetUrl: 'https://hooks.example.test' }, permissions: ['webhook'] },
    { kind: 'channel' as const, id: 'slack', name: 'Slack Bridge', config: { provider: 'slack' }, permissions: ['network', 'channels.send'] },
    { kind: 'email' as const, id: 'mail', name: 'Support Mail', config: { address: 'support@example.test' }, permissions: ['network'] },
  ];
  for (const input of inputs) {
    const result = hub.addIntegration(input, { approval: { permissions: input.permissions, scopes: [] } });
    if (!result.ok) throw new Error(result.reason);
  }
  hub.recordHealth('notes-mcp', true);
  hub.recordHealth('hook', false, 'HTTP 500 from receiver');
  hub.setEnabled('mail', false);
  return hub;
}

function plugin(version: string, overrides: Partial<InstalledPlugin> = {}): InstalledPlugin {
  const manifest = baseManifest({ version });
  return {
    manifest, installedAt: 1, updatedAt: 1, trust: 'verified', signer: 'Acme Publisher', enabled: true,
    grantedPermissions: [...manifest.permissions], grantedScopes: [...manifest.scopes], settings: {}, userData: {},
    ...overrides,
  };
}

it('renders plugin trust, marketplace install/update actions and all six kinds', () => {
  const installed = [
    plugin('1.0.0'),
    { ...plugin('0.5.0', { manifest: baseManifest({ id: 'unsigned.tool', name: 'Unsigned Tool', version: '0.5.0', signature: undefined }), trust: 'unverified', trustReason: 'This package is unsigned.' }), signer: undefined },
  ];
  const marketplace = [
    marketplaceEntry({ manifest: baseManifest({ version: '1.1.0' }) }),
    marketplaceEntry({ manifest: baseManifest({ id: 'fresh.tool', name: 'Fresh Tool', version: '1.0.0', signature: undefined }), category: 'chat', tags: ['fresh'] }),
  ];
  const onInstall = jest.fn();
  const onToggle = jest.fn();
  const view = render(<IntegrationHubPanel installed={installed} marketplace={marketplace} integrations={approvedHub().listIntegrations()} onInstall={onInstall} onToggle={onToggle} />);

  expect(view.getByTestId('integration-hub-panel')).toBeTruthy();
  expect(view.getByTestId('plugin-summary-line')).toHaveTextContent('2 installed · 2 enabled · 1 verified · 1 unverified · 1 updates available');
  expect(view.getByTestId('plugin-row-acme.tools')).toHaveTextContent(/Acme Tools 1\.0\.0/);
  expect(view.getByTestId('plugin-row-acme.tools')).toHaveTextContent(/Update available/);
  expect(view.getByTestId('plugin-trust-acme.tools')).toHaveTextContent(/Verified signer: Acme Publisher/);
  expect(view.getByTestId('plugin-trust-unsigned.tool')).toHaveTextContent(/Unsigned or unverified/);
  expect(view.getByTestId('plugin-row-unsigned.tool')).toHaveTextContent(/Permission: network · Scope: notes:read/);

  expect(view.getByTestId('marketplace-summary-line')).toHaveTextContent('2 listings');
  expect(view.getByTestId('marketplace-row-acme.tools')).toHaveTextContent(/Update available from 1\.0\.0/);
  expect(view.getByTestId('marketplace-trust-fresh.tool')).toHaveTextContent(/Unsigned package/);
  fireEvent.press(view.getByTestId('marketplace-install-acme.tools'));
  fireEvent.press(view.getByTestId('marketplace-install-fresh.tool'));
  expect(onInstall.mock.calls.map((call) => call[0])).toEqual(['acme.tools', 'fresh.tool']);

  for (const kind of ['mcp', 'a2a', 'openapi', 'webhook', 'channel', 'email']) {
    expect(view.getByTestId(`integration-kind-${kind}`)).toBeTruthy();
  }
  expect(view.getByTestId('integration-kind-mcp')).toHaveTextContent(/1 added · 1 connected · 0 errors · 0 disabled · 0 need approval/);
  expect(view.getByTestId('integration-kind-webhook')).toHaveTextContent(/1 added · 0 connected · 1 error · 0 disabled · 0 need approval/);
  expect(view.getByTestId('integration-kind-email')).toHaveTextContent(/1 disabled/);
  expect(view.getByTestId('integration-kind-mcp').props.accessibilityLabel).toContain('MCP server');
  expect(view.getByTestId('integration-summary-line')).toHaveTextContent(/6 added · 1 connected · 1 with errors/);
  expect(view.getByTestId('integration-status-notes-mcp')).toHaveTextContent(/Connected/);
  expect(view.getByTestId('integration-status-hook')).toHaveTextContent(/Error/);
  expect(view.getByTestId('integration-row-hook')).toHaveTextContent(/HTTP 500 from receiver/);
  expect(view.getByTestId('integration-permissions-slack')).toHaveTextContent(/Permissions approved/);
  expect(view.getByTestId('integration-row-slack')).toHaveTextContent(/Chat channel/);
  fireEvent.press(view.getByTestId('integration-toggle-notes-mcp'));
  expect(onToggle).toHaveBeenCalledWith('notes-mcp', false);
});

it('renders empty states and hides install actions without a callback', () => {
  const view = render(<IntegrationHubPanel marketplace={[marketplaceEntry()]} />);
  expect(view.getByTestId('plugin-empty')).toHaveTextContent('No plugins installed.');
  expect(view.getByTestId('integration-summary-line')).toHaveTextContent('0 added · 0 connected · 0 with errors');
  expect(view.queryByTestId('marketplace-install-acme.tools')).toBeNull();
  expect(view.queryByTestId('integration-toggle-notes-mcp')).toBeNull();
  const emptyMarket = render(<IntegrationHubPanel />);
  expect(emptyMarket.getByTestId('marketplace-empty')).toHaveTextContent('No marketplace listings.');
});

/** Presentation model for the integration hub panel. Pure, so it is easy to test. */
import { manifestPermissionLabels } from '../../plugins/manifest';
import { marketplaceEntriesFor, type MarketplaceEntry, type MarketplaceSummary } from '../../plugins/marketplace';
import { trustSummary } from '../../plugins/verifier';
import type { InstalledPlugin } from '../../plugins/types';
import { INTEGRATION_KIND_LABEL, INTEGRATION_KINDS, type IntegrationKind, type IntegrationRecord } from '../../integrations/hub/types';
import { integrationStatusLabel, summarizeIntegrationRecords } from '../../integrations/hub/registry';

export interface PluginPanelRow {
  id: string;
  name: string;
  version: string;
  kind: string;
  enabled: boolean;
  trust: 'verified' | 'unverified' | 'rejected';
  trustLine: string;
  permissions: string[];
  updateAvailable: boolean;
}

export interface KindPanelRow {
  kind: IntegrationKind;
  label: string;
  total: number;
  connected: number;
  errors: number;
  disabled: number;
  needsApproval: number;
  summaryLine: string;
}

export interface IntegrationPanelRow {
  id: string;
  name: string;
  kindLabel: string;
  status: string;
  statusLabel: string;
  enabled: boolean;
  approved: boolean;
  permissionLine: string;
  lastError?: string;
}

export interface IntegrationHubPanelModel {
  plugins: PluginPanelRow[];
  marketplace: MarketplaceSummary[];
  kinds: KindPanelRow[];
  integrations: IntegrationPanelRow[];
  summary: {
    installedCount: number;
    enabledPlugins: number;
    verifiedPlugins: number;
    unverifiedPlugins: number;
    updatesAvailable: number;
    marketplaceCount: number;
    integrationCount: number;
    connectedCount: number;
    errorCount: number;
  };
}

export function buildIntegrationHubPanelModel(input: {
  installed?: readonly InstalledPlugin[];
  marketplace?: readonly MarketplaceEntry[];
  integrations?: readonly IntegrationRecord[];
}): IntegrationHubPanelModel {
  const installed = input.installed ?? [];
  const marketplaceRows = marketplaceEntriesFor(input.marketplace ?? [], installed);
  const updates = new Set(marketplaceRows.filter((entry) => entry.state === 'update-available').map((entry) => entry.id));
  const plugins: PluginPanelRow[] = installed.map((plugin) => ({
    id: plugin.manifest.id,
    name: plugin.manifest.name,
    version: plugin.manifest.version,
    kind: plugin.manifest.kind,
    enabled: plugin.enabled,
    trust: plugin.trust,
    trustLine: trustSummary({ trust: plugin.trust, ...(plugin.signer ? { signer: plugin.signer } : {}), ...(plugin.trustReason ? { reason: plugin.trustReason } : {}) }),
    permissions: manifestPermissionLabels(plugin.manifest),
    updateAvailable: updates.has(plugin.manifest.id),
  }));
  const integrations = input.integrations ?? [];
  const summary = summarizeIntegrationRecords(integrations);
  const kinds: KindPanelRow[] = INTEGRATION_KINDS.map((kind) => {
    const row = summary.byKind[kind];
    const disabled = integrations.filter((record) => record.kind === kind && !record.enabled).length;
    return {
      kind, label: INTEGRATION_KIND_LABEL[kind], total: row.total, connected: row.connected, errors: row.error, disabled, needsApproval: row.needsApproval,
      summaryLine: `${row.total} added · ${row.connected} connected · ${row.error} error${row.error === 1 ? '' : 's'} · ${disabled} disabled · ${row.needsApproval} need approval`,
    };
  });
  return {
    plugins, marketplace: marketplaceRows, kinds,
    integrations: integrations.map((record) => ({
      id: record.id, name: record.name, kindLabel: INTEGRATION_KIND_LABEL[record.kind],
      status: record.status, statusLabel: integrationStatusLabel(record.status), enabled: record.enabled,
      approved: record.approvedAt !== undefined,
      permissionLine: [...record.permissions.map((item) => `Permission: ${item}`), ...record.scopes.map((item) => `Scope: ${item}`)].join(' · ') || 'No extra permissions',
      ...(record.lastError ? { lastError: record.lastError } : {}),
    })),
    summary: {
      installedCount: installed.length,
      enabledPlugins: installed.filter((plugin) => plugin.enabled).length,
      verifiedPlugins: installed.filter((plugin) => plugin.trust === 'verified').length,
      unverifiedPlugins: installed.filter((plugin) => plugin.trust !== 'verified').length,
      updatesAvailable: updates.size,
      marketplaceCount: marketplaceRows.length,
      integrationCount: integrations.length,
      connectedCount: integrations.filter((record) => record.status === 'connected').length,
      errorCount: integrations.filter((record) => record.status === 'error').length,
    },
  };
}

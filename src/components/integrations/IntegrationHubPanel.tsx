import React from 'react';
import { Text, View } from 'react-native';
import { useTheme, useThemedStyles, type ThemeColors, type ThemeShadows } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { Button } from '../Button';
import type { InstalledPlugin } from '../../plugins/types';
import type { MarketplaceEntry } from '../../plugins/marketplace';
import type { IntegrationRecord } from '../../integrations/hub/types';
import { buildIntegrationHubPanelModel } from './integrationPanelModel';

export interface IntegrationHubPanelProps {
  installed?: readonly InstalledPlugin[];
  marketplace?: readonly MarketplaceEntry[];
  integrations?: readonly IntegrationRecord[];
  onInstall?: (pluginId: string) => void;
  onToggle?: (integrationId: string, enabled: boolean) => void;
}

function pluginStatusText(enabled: boolean, updateAvailable: boolean): string {
  const state = enabled ? 'Enabled' : 'Disabled';
  return updateAvailable ? `${state} · Update available` : state;
}

function entrySourceLine(category: string, source: string, author?: string): string {
  return [category, source, ...(author ? [author] : [])].join(' · ');
}

function entryStateLine(entry: { state: string; installedVersion?: string; permissionLine: string }): string {
  const state = entry.state === 'not-installed' ? 'Not installed'
    : entry.state === 'update-available' ? `Update available from ${entry.installedVersion ?? 'older version'}`
      : `Installed ${entry.installedVersion ?? ''}`;
  return `${state} · ${entry.permissionLine}`;
}

function statusColor(status: string, colors: ThemeColors): string {
  if (status === 'connected') return colors.success;
  if (status === 'error') return colors.error;
  if (status === 'disabled') return colors.textMuted;
  return colors.textSecondary;
}

/** Accessible summary of installed plugins, marketplace listings and every integration kind. */
export function IntegrationHubPanel({ installed = [], marketplace = [], integrations = [], onInstall, onToggle }: IntegrationHubPanelProps) {
  const { colors } = useTheme();
  const model = buildIntegrationHubPanelModel({ installed, marketplace, integrations });
  const styles = useThemedStyles(createStyles);
  return (
    <View testID="integration-hub-panel" style={styles.root}>
      <Text accessibilityRole="header" style={styles.heading}>Plugin and integration hub</Text>
      <Text style={styles.note}>
        Plugins declare permissions and secret references. Signatures are checked on install; no package is assumed verified. Credentials stay in secure storage and configs hold references only.
      </Text>

      <View style={styles.section} testID="plugin-summary">
        <Text accessibilityRole="header" style={styles.sectionTitle}>Installed plugins</Text>
        <Text style={styles.summaryText} testID="plugin-summary-line">
          {`${model.summary.installedCount} installed · ${model.summary.enabledPlugins} enabled · ${model.summary.verifiedPlugins} verified · ${model.summary.unverifiedPlugins} unverified · ${model.summary.updatesAvailable} updates available`}
        </Text>
        {model.plugins.length === 0 ? <Text style={styles.empty} testID="plugin-empty">No plugins installed.</Text> : model.plugins.map((plugin) => (
          <View key={plugin.id} style={[styles.row, { borderColor: colors.border }]} testID={`plugin-row-${plugin.id}`}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{`${plugin.name} ${plugin.version}`}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{`${plugin.kind} · ${pluginStatusText(plugin.enabled, plugin.updateAvailable)}`}</Text>
            <Text style={[styles.meta, { color: plugin.trust === 'verified' ? colors.success : colors.textSecondary }]} testID={`plugin-trust-${plugin.id}`}>{plugin.trustLine}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{plugin.permissions.join(' · ') || 'No extra permissions'}</Text>
          </View>
        ))}
      </View>

      <View style={styles.section} testID="marketplace-summary">
        <Text accessibilityRole="header" style={styles.sectionTitle}>Marketplace</Text>
        <Text style={styles.summaryText} testID="marketplace-summary-line">{`${model.summary.marketplaceCount} listing${model.summary.marketplaceCount === 1 ? '' : 's'}`}</Text>
        {model.marketplace.length === 0 ? <Text style={styles.empty} testID="marketplace-empty">No marketplace listings.</Text> : model.marketplace.map((entry) => (
          <View key={entry.id} style={[styles.row, { borderColor: colors.border }]} testID={`marketplace-row-${entry.id}`}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{`${entry.manifest.name} ${entry.manifest.version}`}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{entrySourceLine(entry.category, entry.source, entry.author)}</Text>
            <Text style={[styles.meta, { color: entry.signed ? colors.success : colors.textMuted }]} testID={`marketplace-trust-${entry.id}`}>{entry.trustNote}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{entryStateLine(entry)}</Text>
            {entry.state !== 'installed' && onInstall ? (
              <View style={styles.action}>
                <Button title={entry.state === 'update-available' ? 'Update' : 'Install'} size="small" variant="outline"
                  onPress={() => onInstall(entry.id)} testID={`marketplace-install-${entry.id}`} />
              </View>
            ) : null}
          </View>
        ))}
      </View>

      <View style={styles.section} testID="integration-summary">
        <Text accessibilityRole="header" style={styles.sectionTitle}>Integrations</Text>
        <Text style={styles.summaryText} testID="integration-summary-line">
          {`${model.summary.integrationCount} added · ${model.summary.connectedCount} connected · ${model.summary.errorCount} with errors`}
        </Text>
        {model.kinds.map((row) => (
          <View key={row.kind} style={[styles.kindRow, { borderColor: colors.border }]} testID={`integration-kind-${row.kind}`}
            accessible accessibilityLabel={`${row.label}: ${row.summaryLine}`}>
            <Text style={[styles.kindTitle, { color: colors.text }]}>{row.label}</Text>
            <Text style={[styles.meta, { color: row.errors > 0 ? colors.error : colors.textSecondary }]}>{row.summaryLine}</Text>
          </View>
        ))}
        {model.integrations.map((record) => (
          <View key={record.id} style={[styles.row, { borderColor: colors.border }]} testID={`integration-row-${record.id}`}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{`${record.name} · ${record.kindLabel}`}</Text>
            <Text style={[styles.meta, { color: statusColor(record.status, colors) }]} testID={`integration-status-${record.id}`}>{record.statusLabel}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]} testID={`integration-permissions-${record.id}`}>{`${record.approved ? 'Permissions approved' : 'Needs approval'} · ${record.permissionLine}`}</Text>
            {record.lastError ? <Text accessibilityRole="alert" style={[styles.meta, { color: colors.error }]}>{record.lastError}</Text> : null}
            {onToggle ? (
              <View style={styles.action}>
                <Button title={record.enabled ? 'Disable' : 'Enable'} size="small" variant="outline"
                  onPress={() => onToggle(record.id, !record.enabled)} testID={`integration-toggle-${record.id}`} />
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  root: { gap: SPACING.md },
  heading: { ...TYPOGRAPHY.h2, color: colors.text },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  section: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderRadius: 12, borderColor: colors.border, backgroundColor: colors.surface },
  sectionTitle: { ...TYPOGRAPHY.h3, color: colors.text },
  summaryText: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  empty: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  row: { gap: SPACING.xs, padding: SPACING.sm, borderWidth: 1, borderRadius: 8 },
  kindRow: { gap: SPACING.xs, padding: SPACING.sm, borderWidth: 1, borderRadius: 8 },
  rowTitle: { ...TYPOGRAPHY.body },
  kindTitle: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.bodySmall },
  action: { alignItems: 'flex-start' as const, marginTop: SPACING.xs },
});

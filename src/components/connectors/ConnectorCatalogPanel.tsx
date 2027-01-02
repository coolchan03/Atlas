import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { Button } from '../Button';
import { CHANNEL_CATALOG, channelCatalogInfo } from '../../channelPlugins/registry';
import { CONNECTOR_CATALOG, connectorDefinition } from '../../connectors/catalog';
import type { ChannelKind, ChannelPermission } from '../../channelPlugins/types';
import type { ConnectorId } from '../../connectors/types';

export type CatalogHealthState = 'ready' | 'needs-setup' | 'error';

export interface ChannelSummary {
  kind: ChannelKind;
  label?: string;
  configured: boolean;
  enabled?: boolean;
  permissions?: readonly ChannelPermission[];
  health?: { state: CatalogHealthState; detail: string };
  allowedUserCount?: number;
  allowedChannelCount?: number;
}

export interface ConnectorSummary {
  id: ConnectorId;
  name?: string;
  connected: boolean;
  accountLabel?: string;
  grantedScopes?: readonly string[];
  health?: { state: CatalogHealthState; detail: string };
}

interface PanelProps {
  channels?: readonly ChannelSummary[];
  connectors?: readonly ConnectorSummary[];
  onSelectChannel?: (kind: ChannelKind) => void;
  onSelectConnector?: (id: ConnectorId) => void;
  onRefresh?: () => void;
}

type Colors = ReturnType<typeof useTheme>['colors'];

function statusText(configured: boolean, enabled: boolean | undefined, health: ChannelSummary['health'] | ConnectorSummary['health']): string {
  if (!configured) return 'Not connected';
  if (enabled === false) return 'Off';
  if (!health) return 'Configured';
  if (health.state === 'ready') return 'Ready';
  if (health.state === 'error') return 'Error';
  return 'Needs setup';
}

function statusColor(configured: boolean, health: ChannelSummary['health'] | ConnectorSummary['health'], colors: Colors): string {
  if (!configured) return colors.textMuted;
  if (health?.state === 'error') return colors.error;
  if (health?.state === 'ready') return colors.primary;
  return colors.textSecondary;
}

function ChannelRow({ channel, colors, onSelectChannel }: { channel: ChannelSummary; colors: Colors; onSelectChannel?: (kind: ChannelKind) => void }) {
  const info = channelCatalogInfo(channel.kind);
  const label = channel.label ?? info.label;
  const permissions = channel.permissions ?? info.permissions;
  const configured = channel.configured;
  const status = statusText(configured, channel.enabled, channel.health);
  const body = (
    <>
      <View style={styles.rowHead}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{label}</Text>
        <Text testID={`channel-status-${channel.kind}`} style={[styles.status, { color: statusColor(configured, channel.health, colors) }]}>{status}</Text>
      </View>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{info.description}</Text>
      <Text testID={`channel-permissions-${channel.kind}`} style={[styles.meta, { color: colors.textSecondary }]}>Permissions: {permissions.join(', ') || 'none'}</Text>
      {configured && (channel.allowedUserCount !== undefined || channel.allowedChannelCount !== undefined) ? (
        <Text style={[styles.meta, { color: colors.textMuted }]}>Allowlist: {channel.allowedUserCount ?? 0} people, {channel.allowedChannelCount ?? 0} channels</Text>
      ) : null}
      {channel.health?.detail ? <Text testID={`channel-health-${channel.kind}`} style={[styles.meta, { color: statusColor(configured, channel.health, colors) }]}>{channel.health.detail}</Text> : null}
      {!configured ? <Text style={[styles.meta, { color: colors.textMuted }]}>{info.setup}</Text> : null}
    </>
  );
  return onSelectChannel ? (
    <Pressable testID={`channel-row-${channel.kind}`} accessibilityRole="button" accessibilityLabel={`${label}, ${status}`}
      onPress={() => onSelectChannel(channel.kind)} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      {body}
    </Pressable>
  ) : (
    <View testID={`channel-row-${channel.kind}`} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>{body}</View>
  );
}

function ConnectorRow({ connector, colors, onSelectConnector }: { connector: ConnectorSummary; colors: Colors; onSelectConnector?: (id: ConnectorId) => void }) {
  const definition = connectorDefinition(connector.id);
  const name = connector.name ?? definition.name;
  const status = statusText(connector.connected, undefined, connector.health);
  const granted = connector.grantedScopes?.length ? connector.grantedScopes.join(', ') : definition.oauth.scopes.join(', ') || 'None needed';
  const body = (
    <>
      <View style={styles.rowHead}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{name}</Text>
        <Text testID={`connector-status-${connector.id}`} style={[styles.status, { color: statusColor(connector.connected, connector.health, colors) }]}>{status}</Text>
      </View>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{definition.description}</Text>
      {connector.accountLabel ? <Text style={[styles.meta, { color: colors.textMuted }]}>Account: {connector.accountLabel}</Text> : null}
      <Text testID={`connector-permissions-${connector.id}`} style={[styles.meta, { color: colors.textSecondary }]}>Permissions: {connector.connected ? granted : definition.oauth.scopes.join(', ') || 'None needed'}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>{definition.dataNote}</Text>
      {connector.health?.detail ? <Text testID={`connector-health-${connector.id}`} style={[styles.meta, { color: statusColor(connector.connected, connector.health, colors) }]}>{connector.health.detail}</Text> : null}
    </>
  );
  return onSelectConnector ? (
    <Pressable testID={`connector-row-${connector.id}`} accessibilityRole="button" accessibilityLabel={`${name}, ${status}`}
      onPress={() => onSelectConnector(connector.id)} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      {body}
    </Pressable>
  ) : (
    <View testID={`connector-row-${connector.id}`} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>{body}</View>
  );
}

/** Self-contained catalog for channels and first-party connectors. Pass live summaries or show the empty setup list. */
export function ConnectorCatalogPanel({ channels, connectors, onSelectChannel, onSelectConnector, onRefresh }: PanelProps) {
  const { colors } = useTheme();
  const channelList: readonly ChannelSummary[] = channels ?? CHANNEL_CATALOG.map((item) => ({ kind: item.kind, configured: false }));
  const connectorList: readonly ConnectorSummary[] = connectors ?? CONNECTOR_CATALOG.map((item) => ({ id: item.id, connected: false }));
  return (
    <View testID="connector-catalog-panel" style={styles.container}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Channels and connectors</Text>
        {onRefresh ? <Button title="Refresh" size="small" variant="outline" onPress={onRefresh} testID="connector-catalog-refresh" /> : null}
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Channels carry chat and email. Connectors read or change data in apps you sign in to. A connection is ready only after its sign-in and permissions are saved.
      </Text>
      <Text accessibilityRole="header" style={[styles.section, { color: colors.text }]}>Channels</Text>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.list}>
        {channelList.map((channel) => <ChannelRow key={channel.kind} channel={channel} colors={colors} onSelectChannel={onSelectChannel} />)}
      </ScrollView>
      <Text accessibilityRole="header" style={[styles.section, { color: colors.text }]}>Connectors</Text>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.list}>
        {connectorList.map((connector) => <ConnectorRow key={connector.id} connector={connector} colors={colors} onSelectConnector={onSelectConnector} />)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.h2, flex: 1 },
  section: { ...TYPOGRAPHY.h3, marginTop: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
  list: { maxHeight: 360 },
  row: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.sm, gap: SPACING.xs, minHeight: SIZES.touchTarget },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  rowTitle: { ...TYPOGRAPHY.body, fontWeight: '600', flex: 1 },
  status: { ...TYPOGRAPHY.bodySmall, fontWeight: '600' },
  description: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.bodySmall },
});

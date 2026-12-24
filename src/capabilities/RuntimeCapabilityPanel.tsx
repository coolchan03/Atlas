/** Small capability panel for Help and Work (final candidate audit L29). Shows plain runtime status per feature. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { useMcpStore } from '../stores/mcpStore';
import {
  RUNTIME_STATUS_LABEL,
  buildRuntimeCapabilities,
  liveRuntimeFacts,
  type RuntimeCapability,
  type RuntimeCapabilityStatus,
} from './runtimeCapabilities';

interface RuntimeCapabilityPanelProps {
  /** Fixed capabilities for tests; when omitted the live app facts are read. */
  capabilities?: RuntimeCapability[];
  fullWidth?: boolean;
}

export const RuntimeCapabilityPanel: React.FC<RuntimeCapabilityPanelProps> = ({ capabilities, fullWidth = false }) => {
  const { colors } = useTheme();
  // Re-render when a model, remote model or MCP server changes.
  useAppStore((state) => state.loadedTextModelId);
  useRemoteServerStore((state) => state.activeRemoteTextModelId);
  useMcpStore((state) => state.servers);
  const list = capabilities ?? buildRuntimeCapabilities(liveRuntimeFacts());
  const tone = (status: RuntimeCapabilityStatus): string => {
    if (status === 'available') return colors.success;
    if (status === 'requires-approval' || status === 'setup-needed') return colors.warning;
    if (status === 'unsupported') return colors.textMuted;
    return colors.error;
  };
  return (
    <View
      style={[styles.card, fullWidth && styles.fullWidth, { borderColor: colors.border, backgroundColor: colors.surface }]}
      testID="runtime-capability-panel"
    >
      <Text style={[styles.title, { color: colors.text }]}>What works on this device now</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        These states come from this build, the loaded model and the saved servers. They show what can run, not a test on real hardware.
      </Text>
      {list.map((capability) => (
        <View
          key={capability.id}
          style={[styles.row, { borderColor: colors.border }]}
          testID={`runtime-capability-${capability.id}`}
          accessible
          accessibilityLabel={`${capability.label}: ${RUNTIME_STATUS_LABEL[capability.status]}. ${capability.detail}`}
        >
          <View style={styles.rowHead}>
            <Text style={[styles.name, { color: colors.text }]}>{capability.label}</Text>
            <Text style={[styles.status, { color: tone(capability.status) }]} testID={`runtime-capability-status-${capability.id}`}>
              {RUNTIME_STATUS_LABEL[capability.status]}
            </Text>
          </View>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{capability.detail}</Text>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  fullWidth: { width: '100%' },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  name: { ...TYPOGRAPHY.bodySmall, flexShrink: 1 },
  status: { ...TYPOGRAPHY.meta },
});

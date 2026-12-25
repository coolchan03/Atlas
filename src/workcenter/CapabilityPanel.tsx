/** Actual capability and privacy state for this device and model (audit H10). Never lists tools this build cannot use. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { liveCapabilities } from './capabilities';

function toolLine(label: string, tools: string[]): string {
  if (tools.length === 0) return `${label}: none`;
  const shown = tools.slice(0, 8).join(', ');
  return `${label} (${tools.length}): ${shown}${tools.length > 8 ? ', ...' : ''}`;
}

export const CapabilityPanel: React.FC = () => {
  const { colors } = useTheme();
  // Re-render when the active model or a server changes.
  useAppStore((state) => state.loadedTextModelId);
  useRemoteServerStore((state) => state.activeRemoteTextModelId);
  const caps = liveCapabilities();
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="capability-panel">
      <Text style={[styles.title, { color: colors.text }]}>What this device can do</Text>
      <Text style={[styles.meta, { color: colors.text }]} testID="capability-model">{caps.model.label}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-privacy">{caps.model.privacy}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Works offline: {caps.offlineReady.join('; ')}.</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-connected">
        {caps.connected.length
          ? `Connected accounts: ${caps.connected.map((entry) => entry.label).join('; ')}.`
          : 'Connected accounts: none.'}
      </Text>
      {caps.limitations.map((line) => (
        <Text key={line} style={[styles.meta, { color: colors.textSecondary }]}>Limit: {line}</Text>
      ))}
      {caps.platformOnly.length > 0 && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-unavailable">
          Not available on this build: {caps.platformOnly.slice(0, 10).join(', ')}{caps.platformOnly.length > 10 ? ', ...' : ''}.
        </Text>
      )}
      {caps.unavailableOperations.length > 0 && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-unavailable-operations">
          Platform features not available: {caps.unavailableOperations.join(', ')}.
        </Text>
      )}
      {caps.needsSetup.map((entry) => (
        <Text key={entry.operation} style={[styles.meta, { color: colors.textSecondary }]} testID={`capability-needs-setup-${entry.operation}`}>
          Needs setup ({entry.operation}): {entry.reason} {entry.action}
        </Text>
      ))}
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="capability-permissions">
        {toolLine('Can read', caps.permissions.read)}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{toolLine('Can change', caps.permissions.modify)}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{toolLine('Can run', caps.permissions.execute)}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{toolLine('Can send', caps.permissions.send)}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
});

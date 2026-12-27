/**
 * Shelly status badge (audit H05): a small picture pose plus plain text that says what the agent is doing. The text
 * is always shown and read by screen readers; the picture is decorative, so it never carries meaning alone.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ShellyArt } from '../assistant/ShellyArt';
import { AGENT_STATUS_META, type AgentStatus } from '../design/shellyStates';
import { toneColorKey } from '../design/system';

export interface AgentStatusBadgeProps {
  status: AgentStatus;
  /** Optional extra line, for example the active tool or step. */
  detail?: string;
  compact?: boolean;
  testID?: string;
}

export const AgentStatusBadge: React.FC<AgentStatusBadgeProps> = ({ status, detail, compact = false, testID = 'agent-status-badge' }) => {
  const { colors } = useTheme();
  const meta = AGENT_STATUS_META[status];
  const toneColor = colors[toneColorKey(meta.tone)];
  const spoken = detail ? `${meta.label}. ${detail}` : meta.label;
  return (
    <View style={styles.row} accessible accessibilityLabel={spoken} accessibilityLiveRegion="polite" testID={testID}>
      <ShellyArt size={compact ? 22 : 30} variant={meta.variant} decorative testID={`${testID}-art`} />
      <View style={styles.text}>
        <Text style={[styles.label, { color: toneColor }]} testID={`${testID}-label`}>{meta.label}</Text>
        {detail ? <Text style={[styles.detail, { color: colors.textSecondary }]} numberOfLines={1} testID={`${testID}-detail`}>{detail}</Text> : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 28 },
  text: { flexShrink: 1 },
  label: { ...TYPOGRAPHY.body },
  detail: { ...TYPOGRAPHY.meta },
});

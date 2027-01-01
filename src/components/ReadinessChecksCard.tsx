/** Acceptance readiness checks (audit A03). Runs a harmless registered action and records an evidence receipt. */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ACCEPTANCE_TOOL_PROBES, runToolReadiness, type ProbeExecutor } from '../acceptance/probes';
import { useAcceptanceStore } from '../acceptance/store';
import type { ReadinessReceipt } from '../acceptance/types';
import { executeToolCall } from '../services/tools/handlers';
import { runGatedTool } from '../services/tools/toolGate';
import type { ToolCall } from '../services/tools/types';

const runRealTool: ProbeExecutor = async ({ toolId, args, signal }) => {
  const call: ToolCall = { id: `acceptance-${toolId}`, name: toolId, arguments: args, signal };
  const result = await runGatedTool(call, undefined, () => executeToolCall(call));
  if (result.error) return { ok: false, type: 'string', error: result.error };
  return { ok: true, type: typeof result.content === 'string' ? 'string' : 'unknown', value: result.content };
};

/** Lists only tools with a harmless probe. The button records the pass, fail or blocked receipt. */
export const ReadinessChecksCard: React.FC = () => {
  const { colors } = useTheme();
  const record = useAcceptanceStore((state) => state.record);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<ReadinessReceipt | null>(null);
  const check = async (toolId: string) => {
    setBusy(toolId);
    try {
      const receipt = await runToolReadiness({ toolId, execute: runRealTool });
      record(receipt);
      setLast(receipt);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="readiness-checks">
      <Text style={[styles.title, { color: colors.text }]}>Readiness checks</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        Run one harmless action for a tool and record a checked receipt. Nothing is sent, saved or changed.
      </Text>
      {Object.keys(ACCEPTANCE_TOOL_PROBES).map((toolId) => (
        <View key={toolId} style={styles.row}>
          <Text style={[styles.meta, styles.grow, { color: colors.text }]} testID={`readiness-label-${toolId}`}>
            {toolId}: {ACCEPTANCE_TOOL_PROBES[toolId].action}
          </Text>
          <TouchableOpacity style={styles.tapRow} onPress={() => { void check(toolId); }} disabled={busy !== null}
            accessibilityRole="button" accessibilityState={{ disabled: busy !== null }} testID={`readiness-check-${toolId}`} accessibilityLabel={`Run check for ${toolId}`}>
            <Text style={[styles.linkText, { color: colors.primary }]}>{busy === toolId ? 'Checking…' : 'Run check'}</Text>
          </TouchableOpacity>
        </View>
      ))}
      {last && (
        <Text style={[styles.meta, { color: last.status === 'pass' ? colors.success : colors.error }]} testID="readiness-last-result">
          {last.targetId}: {last.status}. {last.postcondition.detail}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  tapRow: { minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  linkText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
});

import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppSheet } from './AppSheet';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useRemoteUsageStore, type UsageEntry, type UsageSettings } from '../stores/remoteUsageStore';
import { monthStart, spentSince, usageTotals, type UsageTotals } from '../services/remoteUsage';
import { showMoney } from '../currency/convert';
import { readNumber } from '../workflows/calc';

const formatSeconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
const parseAmount = (text: string): number => {
  const n = readNumber(text) ?? 0;
  return n >= 0 ? n : 0;
};

function TotalsBlock({ label, totals }: { label: string; totals: UsageTotals }) {
  const { colors } = useTheme();
  return (
    <View testID="usage-totals" style={[styles.block, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={[styles.title, { color: colors.text }]}>{label}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {totals.replies} remote replies · {totals.inputTokens} tokens in · {totals.outputTokens} tokens out
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        Cost {showMoney(totals.costUnits)} · time {formatSeconds(totals.durationMs)}
      </Text>
    </View>
  );
}

function SettingField({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const { colors } = useTheme();
  const [text, setText] = useState(String(value));
  return (
    <View style={styles.field}>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{label}</Text>
      <TextInput accessibilityLabel={label}
        testID={`usage-field-${label.toLowerCase().replace(/\s+/g, '-')}`}
        keyboardType="decimal-pad"
        value={text}
        onChangeText={setText}
        onEndEditing={() => { const n = parseAmount(text); setText(String(n)); onCommit(n); }}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
      />
    </View>
  );
}

/** Tokens, money and time for this chat and its project, the month's spend against the cap, and the settings that drive them. */
export function UsageSheet({ visible, onClose, conversationId, projectId }: { visible: boolean; onClose: () => void; conversationId: string; projectId?: string }) {
  const { colors } = useTheme();
  const allEntries = useRemoteUsageStore((s) => s.entries);
  const settings = useRemoteUsageStore((s) => s.settings);
  const setSettings = useRemoteUsageStore((s) => s.setSettings);
  const chatTotals = useMemo(() => usageTotals(allEntries.filter((e: UsageEntry) => e.conversationId === conversationId)), [allEntries, conversationId]);
  const projectTotals = useMemo(() => usageTotals(allEntries.filter((e: UsageEntry) => !!projectId && e.projectId === projectId)), [allEntries, projectId]);
  const spent = spentSince(allEntries, monthStart(Date.now()));
  const commit = (patch: Partial<UsageSettings>) => setSettings(patch);
  return (
    <AppSheet visible={visible} title="Usage and cost" onClose={onClose} enableDynamicSizing>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
        <TotalsBlock label="This chat" totals={chatTotals} />
        {!!projectId && <TotalsBlock label="This project" totals={projectTotals} />}
        <View style={[styles.block, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.title, { color: colors.text }]}>This month</Text>
          <Text testID="usage-month-spent" style={[styles.meta, { color: colors.textSecondary }]}>
            {showMoney(spent)} spent{settings.monthlyCap > 0 ? ` of ${showMoney(settings.monthlyCap)} cap. Remote calls stop at the cap.` : '. No cap set.'}
          </Text>
        </View>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Money is counted only when prices are set. Token counts are estimates unless the server reports them. Prices and the cap use your own currency units.
        </Text>
        <SettingField label="Monthly cap" value={settings.monthlyCap} onCommit={(n) => commit({ monthlyCap: n })} />
        <SettingField label="Input price per million tokens" value={settings.inputPricePerMTok} onCommit={(n) => commit({ inputPricePerMTok: n })} />
        <SettingField label="Output price per million tokens" value={settings.outputPricePerMTok} onCommit={(n) => commit({ outputPricePerMTok: n })} />
      </ScrollView>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, gap: SPACING.md },
  block: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  note: { ...TYPOGRAPHY.bodySmall },
  field: { gap: SPACING.xs },
  input: { ...TYPOGRAPHY.bodySmall, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
});

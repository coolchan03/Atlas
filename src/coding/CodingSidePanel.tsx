/**
 * The coding layout on wide windows (Windows, tablets). In a coding chat the messages keep the left side and a panel on the right
 * shows the job's task list and the command that runs now, with its output and a Stop button. Phones keep the one column, with
 * the command card above the message box.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useWideLayout } from '../hooks/useWideLayout';
import { useCodingTaskLists, type CodingStep } from './codingTaskList';
import { LiveShellCard } from './LiveShellCard';
import { ShellyArt } from '../assistant/ShellyArt';

const ICON: Record<CodingStep['state'], string> = { todo: 'circle', doing: 'arrow-right-circle', done: 'check-circle' };
/** Wider than this, a coding chat gets the side panel. */
const PANEL_MIN_WIDTH = 1000;

/** True when the window is wide enough for the side panel. */
export function useCodingPanel(isCodingChat: boolean): boolean {
  const { width } = useWideLayout();
  return isCodingChat && width >= PANEL_MIN_WIDTH;
}

const CodingSteps: React.FC<{ chatId: string | null | undefined }> = ({ chatId }) => {
  const { colors } = useTheme();
  const steps = useCodingTaskLists((s) => (chatId ? s.lists[chatId]?.steps : undefined)) ?? [];
  if (!steps.length) return (
    <View style={styles.empty}>
      <ShellyArt size={104} variant="coding" testID="shelly-coding-art" />
      <Text style={[styles.meta, { color: colors.textMuted }]}>The task list shows here once a coding job starts.</Text>
    </View>
  );
  const done = steps.filter((s) => s.state === 'done').length;
  return (
    <View style={styles.steps} testID="coding-panel-steps">
      <Text style={[styles.meta, { color: colors.textMuted }]}>{done} of {steps.length} done</Text>
      {steps.map((s, i) => (
        <View key={`${i}-${s.text}`} style={styles.step}>
          <Icon name={ICON[s.state]} size={14} color={s.state === 'doing' ? colors.primary : colors.textMuted} />
          <Text style={[styles.text, { color: s.state === 'done' ? colors.textMuted : colors.text }]}>{s.text}</Text>
        </View>
      ))}
    </View>
  );
};

/** Lays the chat beside the panel when shown; otherwise renders the chat alone. */
export const CodingSplit: React.FC<{ show: boolean; chatId: string | null | undefined; children: React.ReactNode }> = ({ show, chatId, children }) => {
  const { colors } = useTheme();
  if (!show) return <>{children}</>;
  return (
    <View style={styles.row}>
      <View style={styles.chat}>{children}</View>
      <ScrollView style={[styles.panel, { borderColor: colors.border }]} contentContainerStyle={styles.panelBody} testID="coding-panel">
        <Text style={[styles.heading, { color: colors.text }]}>Task list</Text>
        <CodingSteps chatId={chatId} />
        <Text style={[styles.heading, { color: colors.text }]}>Command</Text>
        <LiveShellCard />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flex: 1, minHeight: 0, flexDirection: 'row' },
  chat: { flex: 1, minWidth: 0 },
  panel: { flexGrow: 0, flexShrink: 0, flexBasis: 340, borderLeftWidth: StyleSheet.hairlineWidth },
  panelBody: { padding: SPACING.md, gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.body },
  steps: { gap: SPACING.xs },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  text: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  meta: { ...TYPOGRAPHY.meta },
  empty: { alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.md },
});

/**
 * One visible entrypoint to Long run from Agent and Code modes (audit AG-024). Long runs stay a Mini App,
 * use the same durable execution ledger as Work center and tasks, and can be started with the last chat request.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useLongRuns } from './store';

export interface LongRunEntryCardProps {
  mode: 'agent' | 'code';
  /** Last request in the chat, offered as the long-run instruction. */
  starter?: string;
}

export const LongRunEntryCard: React.FC<LongRunEntryCardProps> = ({ mode, starter }) => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const jobs = useLongRuns((state) => state.jobs);
  const running = jobs.filter((job) => job.status === 'running').length;
  const paused = jobs.filter((job) => job.status === 'paused').length;
  const finished = jobs.filter((job) => job.status === 'done' || job.status === 'cancelled').length;
  const activeText = running || paused
    ? `${running} running · ${paused} paused${finished ? ` · ${finished} finished` : ''} · same record in Work center`
    : finished
      ? `${finished} saved run${finished === 1 ? '' : 's'} · shown in Work center`
      : 'No long runs yet · progress appears in Work center';
  const note = mode === 'code'
    ? 'Run one job over project files. Checkpoints, milestones and the report use the shared work record.'
    : 'Run one job over many documents. Checkpoints, milestones and the report use the shared work record.';
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="longrun-entry-card">
      <View style={styles.head}>
        <Icon name="layers" size={16} color={colors.primary} />
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>Long run</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>{note}</Text>
        </View>
      </View>
      <Text testID="longrun-entry-active" style={[styles.meta, { color: colors.textMuted }]}>{activeText}</Text>
      <View style={styles.actions}>
        <Button
          title="Open Long run"
          size="small"
          onPress={() => navigation.navigate('LongRun', starter ? { starter } : undefined)}
          testID="longrun-entry-open"
        />
        <Button
          title="Work center"
          size="small"
          variant="outline"
          onPress={() => navigation.navigate('WorkCenter')}
          testID="longrun-entry-work"
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { marginHorizontal: SPACING.md, marginTop: SPACING.xs, padding: SPACING.sm, borderRadius: SPACING.sm, borderWidth: 1, gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.meta },
  meta: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
});

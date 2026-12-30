import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';
import { useWideLayout } from '../hooks/useWideLayout';
import { useSchedule } from '../schedule/store';
import { Button } from '../components/Button';
import { watchSummary, watcherRows, type WatcherRow } from './watchers';
import { WatcherCard } from './WatcherCard';
import { NewWatchBox } from './NewWatchBox';

/**
 * Everything Atlas watches, on one screen: web pages, GitHub repos, YouTube channels, company results and news. Each card says what it watches, when
 * it looks and when it last looked, keeps the changes it has reported, and hands a result on to a chat or another screen.
 */
export const WatchersScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const wide = useWideLayout();
  const tasks = useSchedule((s) => s.tasks);
  const remove = useSchedule((s) => s.remove);
  const rows = watcherRows(tasks);
  const [checking, setChecking] = useState<string | null>(null);
  const checkNow = async (row: WatcherRow) => {
    setChecking(row.id);
    try {
      const { runTask } = require('../schedule/runner') as typeof import('../schedule/runner');
      const error = await runTask(row.id);
      if (error) Alert.alert('The check did not run', error);
    } finally { setChecking(null); }
  };

  const checkAll = async () => {
    for (const row of rows.filter((r) => r.enabled)) await checkNow(row);
  };
  const confirmRemove = (row: WatcherRow) => Alert.alert('Stop watching?', `${row.name} will be removed.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => remove(row.id) },
  ]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Watchers" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} testID="watchers-screen" keyboardShouldPersistTaps="handled">
        <NewWatchBox />
        {rows.length > 0 && (
          <View style={styles.summary}>
            <Text style={[styles.meta, { color: colors.textSecondary }]} testID="watchers-summary">{watchSummary(rows)}</Text>
            <Button title="Check all now" variant="outline" size="small" onPress={() => { void checkAll(); }} disabled={checking !== null} testID="watchers-check-all" />
          </View>
        )}
        {!rows.length ? (
          <EmptyState icon="eye" title="Nothing is watched yet" body={'Add one above, or ask in a chat, for example "watch this page for changes" or "watch AAPL earnings".'} testID="watchers-empty" />
        ) : rows.map((row) => <WatcherCard key={row.id} row={row} navigation={navigation} checking={checking} onCheck={(r) => { void checkNow(r); }} onRemove={confirmRemove} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.md },
  meta: { ...TYPOGRAPHY.meta, flex: 1 },
});

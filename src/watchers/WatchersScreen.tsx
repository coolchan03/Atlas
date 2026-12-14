import React from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';
import { useWideLayout } from '../hooks/useWideLayout';
import { useSchedule } from '../schedule/store';
import { watcherRows, type WatcherRow } from './watchers';

/**
 * Everything Atlas watches, on one screen: web pages, GitHub repos, YouTube channels, company results and news. Each row says what it watches, when
 * it looks and when it last looked; a switch pauses it, and the last result opens as a chat. New watches come from a chat
 * ("watch this page", "watch this channel") or from Scheduled tasks.
 */
export const WatchersScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const wide = useWideLayout();
  const tasks = useSchedule((s) => s.tasks);
  const update = useSchedule((s) => s.update);
  const remove = useSchedule((s) => s.remove);
  const rows = watcherRows(tasks);

  const confirmRemove = (row: WatcherRow) => Alert.alert('Stop watching?', `${row.name} will be removed.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => remove(row.id) },
  ]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Watchers" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} testID="watchers-screen">
        {!rows.length ? (
          <EmptyState icon="eye" title="Nothing is watched yet" body={'Ask in a chat, for example "watch this page for changes", "watch this YouTube channel" or "watch AAPL earnings".'} testID="watchers-empty" />
        ) : rows.map((row) => (
          <View key={row.id} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`watcher-${row.id}`}>
            <View style={styles.top}>
              <View style={styles.text}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{row.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>{`${row.kind}: ${row.target}`}</Text>
              </View>
              <Switch value={row.enabled} onValueChange={(on) => update(row.id, { enabled: on })} accessibilityLabel={`Watch ${row.name}`} />
            </View>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{`${row.when}. ${row.lastChecked}.`}</Text>
            {row.error ? <Text style={[styles.meta, { color: colors.error }]}>{`Last check failed: ${row.error}`}</Text> : null}
            <View style={styles.actions}>
              {row.chatId ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('Chat', { conversationId: row.chatId })}>
                  <Text style={[styles.link, { color: colors.primary }]}>Open last result</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity accessibilityRole="button" onPress={() => confirmRemove(row)}>
                <Text style={[styles.link, { color: colors.error }]}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  row: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  top: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  text: { flex: 1 },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row', gap: SPACING.lg, marginTop: SPACING.xs },
  link: { ...TYPOGRAPHY.body },
});

import React, { useEffect } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card } from '../../components';
import { useTheme } from '../../theme';
import { restoreFromTrash, trashItemRecoverable, TRASH_DAYS, useTrash } from '../../trash/trash';
import { FONT_SIZE, SPACING } from '../../constants';
import { SIZES } from '../../design/tokens';

/** Chats, courses, projects and agents deleted in the last days, with Restore. Protected and private items are never listed (their deletion is permanent). */
export const RecentlyDeletedSection: React.FC = () => {
  const { colors } = useTheme();
  const items = useTrash((s) => s.items);
  const projects=require('../../stores/projectStore').useProjectStore((s:any)=>s.projects);
  // Subscribe to project changes so a protected or missing source never exposes its old title.
  void projects;
  useEffect(() => { useTrash.getState().purgeExpired(); }, []);
  if (items.length === 0) return null;
  return (
    <Card style={styles.card} testID="recently-deleted">
      <Text style={[styles.title, { color: colors.text }]}>Recently deleted</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Kept for {TRASH_DAYS} days, then gone for good. Locked and private items are not kept.</Text>
      {items.map((i) => {const allowed=trashItemRecoverable(i);const label=allowed?i.title:'Restricted item';return (
        <View key={i.id} style={styles.row} testID={`trash-${i.id}`}>
          <Text style={[styles.grow, { color: colors.text }]} numberOfLines={1}>{KIND_LABEL[i.kind]}: {label}</Text>
          <TouchableOpacity style={styles.button} accessibilityRole="button" disabled={!allowed} accessibilityState={{ disabled: !allowed }} accessibilityLabel={`Restore ${label}`} testID={`trash-restore-${i.id}`}
            onPress={() => { const why = restoreFromTrash(i.id); if (why) Alert.alert('Not restored', why); }}>
            <Text style={{ color: colors.primary }}>Restore</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel={`Delete ${label} for good`} testID={`trash-discard-${i.id}`}
            onPress={() => Alert.alert('Delete for good?', 'This cannot be undone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => useTrash.getState().discard(i.id) }])}>
            <Text style={{ color: colors.error }}>Delete</Text>
          </TouchableOpacity>
        </View>
      );})}
    </Card>
  );
};

const KIND_LABEL = { chat: 'Chat', course: 'Course', project: 'Project', agent: 'Agent' } as const;

const styles = StyleSheet.create({
  card: { marginHorizontal: SPACING.lg, marginBottom: SPACING.md },
  title: { fontSize: FONT_SIZE.subtitle },
  note: { marginTop: SPACING.xs, marginBottom: SPACING.xs + SPACING.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  grow: { flex: 1 },
  button: { minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xs + SPACING.xxs },
});

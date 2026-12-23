/** Offline-first recovery: kept drafts, safe retries and actions that wait for the person (audit H14). */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores/appStore';
import { describeDegradation, draftPreview, useDraftRecovery, useRetryQueue } from './offline';
import { sinceText } from './progress';

export const OfflineRecoveryPanel: React.FC = () => {
  const { colors } = useTheme();
  const drafts = useDraftRecovery((state) => state.drafts);
  const removeDraft = useDraftRecovery((state) => state.removeDraft);
  const safe = useRetryQueue((state) => state.safe);
  const review = useRetryQueue((state) => state.review);
  const removeRetry = useRetryQueue((state) => state.remove);
  const localModelLoaded = !!useAppStore((state) => state.loadedTextModelId);
  const list = Object.values(drafts).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="offline-panel">
      <Text style={[styles.title, { color: colors.text }]}>Offline drafts and safe retries</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>If the connection is lost: {describeDegradation({ online: false, localModelLoaded })}</Text>
      <Text style={[styles.meta, { color: colors.text }]}>Kept drafts ({list.length})</Text>
      {list.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="drafts-none">No unsent drafts are kept.</Text>}
      {list.map((draft, index) => (
        <View key={draft.key} style={[styles.row, { borderColor: colors.border }]} testID={`draft-${index}`}>
          <Text style={[styles.meta, { color: colors.text }]}>{draftPreview(draft)}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Saved {sinceText(Math.max(0, Date.now() - draft.updatedAt))}{draft.sentAt ? ' · already sent' : ''}</Text>
          <TouchableOpacity onPress={() => removeDraft(draft.key)} accessibilityRole="button" testID={`draft-remove-${index}`} style={[styles.action, { borderColor: colors.border }]}>
            <Text style={[styles.meta, { color: colors.primary }]}>Remove draft</Text>
          </TouchableOpacity>
        </View>
      ))}
      <Text style={[styles.meta, { color: colors.text }]}>Safe retries (read-only): {safe.length}</Text>
      {safe.map((item, index) => (
        <View key={item.id} style={[styles.row, { borderColor: colors.border }]} testID={`retry-safe-${index}`}>
          <Text style={[styles.meta, { color: colors.text }]}>{item.label}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{item.reason}</Text>
          <TouchableOpacity onPress={() => removeRetry(item.id)} accessibilityRole="button" testID={`retry-safe-remove-${index}`} style={[styles.action, { borderColor: colors.border }]}>
            <Text style={[styles.meta, { color: colors.primary }]}>Remove</Text>
          </TouchableOpacity>
        </View>
      ))}
      <Text style={[styles.meta, { color: colors.text }]}>Waits for you (sends or changes data): {review.length}</Text>
      {review.map((item, index) => (
        <View key={item.id} style={[styles.row, { borderColor: colors.border }]} testID={`retry-review-${index}`}>
          <Text style={[styles.meta, { color: colors.text }]}>{item.label}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{item.reason}</Text>
          <TouchableOpacity onPress={() => removeRetry(item.id)} accessibilityRole="button" testID={`retry-review-remove-${index}`} style={[styles.action, { borderColor: colors.border }]}>
            <Text style={[styles.meta, { color: colors.primary }]}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  action: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
});

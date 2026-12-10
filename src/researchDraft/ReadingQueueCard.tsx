import React from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useReadingQueue } from './readingQueueStore';

/** The documents queued to be read for one project. Scanned PDFs are read from their pictures when a vision model is loaded. */
export const ReadingQueueCard: React.FC<{ projectId: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const items = useReadingQueue((s) => s.items).filter((i) => i.projectId === projectId);
  const markRead = useReadingQueue((s) => s.markRead);
  if (items.length === 0) return null;
  return (
    <View style={styles.card} testID="reading-queue">
      <Text style={styles.title}>Reading queue</Text>
      {items.map((item) => (
        <View key={item.id} style={styles.row} testID="reading-queue-item">
          <View style={styles.grow}>
            <Text style={styles.body} numberOfLines={1}>{`${item.title} · ${item.kind === 'pdf' ? 'PDF' : 'Text'} · ${item.status === 'read' ? 'Read' : 'To read'}`}</Text>
          </View>
          {item.status === 'queued' && <Button title="Mark read" variant="outline" onPress={() => markRead(item.id)} testID={`reading-queue-read-${item.id}`} />}
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, marginHorizontal: SPACING.md, marginBottom: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

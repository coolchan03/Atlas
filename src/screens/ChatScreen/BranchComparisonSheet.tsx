import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppSheet } from '../../components/AppSheet';
import { useTheme } from '../../theme';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { branchComparison } from '../../services/chatBranches';
import { FONT_SIZE, SPACING } from '../../constants';

export function BranchComparisonSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { colors } = useTheme();
  // Live subscriptions: locking/deleting a source or changing its project immediately hides its answer.
  useChatStore(s => s.conversations);
  useProjectStore(s => s.projects);
  const result = branchComparison(id);
  return (
    <AppSheet visible onClose={onClose} title="Compare branch replies" snapPoints={['90%']}>
      <ScrollView contentContainerStyle={styles.content} testID="branch-comparison">
        {!result ? <Text style={{ color: colors.textSecondary }}>Two completed replies to the same unchanged text question are required. Open both chats if they are protected.</Text> : <>
          <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">Question</Text>
          <Text selectable style={{ color: colors.text }}>{result.prompt}</Text>
          {([['Original', result.original], ['Branch', result.alternative]] as const).map(([label, answer]) => (
            <View key={label} style={[styles.answer, { borderColor: colors.border }]}>
              <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">{label}</Text>
              <Text style={{ color: colors.textSecondary }}>{answer.model}</Text>
              <Text selectable style={{ color: colors.text }}>{answer.text}</Text>
            </View>
          ))}
          <Text style={{ color: colors.textMuted }}>This compares the recorded text, not factual accuracy. Neither answer is selected automatically.</Text>
        </>}
      </ScrollView>
    </AppSheet>
  );
}
const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md },
  heading: { fontWeight: '400', fontSize: FONT_SIZE.title },
  answer: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
});

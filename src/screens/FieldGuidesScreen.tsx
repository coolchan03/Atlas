import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';
import { TYPOGRAPHY, SPACING } from '../constants';
import { CRAFT_GUIDES, type CraftGuide } from '../atlasTools/craftGuides';

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, width: '100%' as const, maxWidth: 920, alignSelf: 'center' as const },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.lg, marginBottom: SPACING.lg },
  summary: { marginTop: SPACING.xs },
  step: { flexDirection: 'row', marginTop: SPACING.sm },
  stepNumber: { width: 24 },
  stepText: { flex: 1 },
  source: { marginTop: SPACING.md },
});

const GuideCard: React.FC<{ guide: CraftGuide; colors: ReturnType<typeof useTheme>['colors'] }> = ({ guide, colors }) => (
  <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`craft-guide-${guide.id}`}>
    <Text accessibilityRole="header" style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>{guide.title}</Text>
    <Text style={[styles.summary, { color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }]}>{guide.summary}</Text>
    {guide.steps.map((step, i) => (
      <View key={`${guide.id}-${i}`} style={styles.step}>
        <Text style={[styles.stepNumber, { color: colors.primary, ...TYPOGRAPHY.body }]}>{`${i + 1}.`}</Text>
        <Text style={[styles.stepText, { color: colors.text, ...TYPOGRAPHY.body }]}>{step}</Text>
      </View>
    ))}
    <Text style={[styles.source, { color: colors.textMuted, ...TYPOGRAPHY.meta }]}>Source: {guide.source}</Text>
  </View>
);

/** Offline stitching and knitting guides. Static content, no network. */
export const FieldGuidesScreen: React.FC = () => {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScreenHeader title="Stitching and knitting" colors={colors} />
      <ScrollView contentContainerStyle={styles.content}>
        {CRAFT_GUIDES.map((guide) => <GuideCard key={guide.id} guide={guide} colors={colors} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

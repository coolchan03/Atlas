/**
 * Settings > Advanced > Market Research starter. The same card shown on the Market Research project page, here
 * so a person who hid the starter can read what it is and restore it later.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { MarketResearchStartCard } from './MarketResearchStartCard';

export const MarketResearchStarterScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Market Research starter" />}
      <ScrollView contentContainerStyle={styles.scroll} testID="market-research-starter-screen">
        <View style={styles.intro}>
          {embedded && <Text style={[styles.title, { color: colors.text }]}>Market Research starter</Text>}
          <Text style={[styles.lead, { color: colors.textSecondary }]}>
            This starter project keeps the research protocol, your data notes and the links to Statistics, Code Sandbox,
            reports and Hypothesis Lab in one place. Hide it if you do not need it; nothing you added is deleted.
          </Text>
        </View>
        <MarketResearchStartCard embedded />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { paddingBottom: SPACING.xxl },
  intro: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h2 },
  lead: { ...TYPOGRAPHY.bodySmall },
});

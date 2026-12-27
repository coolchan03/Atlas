/**
 * Settings > Advanced > Show AI usage details (S2-03). One switch, off by default, for the advanced readouts in chat:
 * token counts, tokens per second, reply time, backend and context use. The text below says exactly what changes.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { ShowGenerationDetailsToggle } from '../components/settings/textGenAdvancedSections';

const ITEMS = [
  'Token counts and context use for each reply',
  'Tokens per second and reply time',
  'Backend, GPU and NPU readouts that are available on this device',
  'Diagnostics, performance checks and test results',
];

export const UsageDetailsScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="AI usage details" />}
      <ScrollView contentContainerStyle={styles.content} testID="usage-details-screen">
        <Text style={[styles.lead, { color: colors.textSecondary }]}>
          Normal chat shows only the conversation, the message box, Shelly and one compact line about current work.
          Switch this on to see the extra numbers. It stays off unless you turn it on.
        </Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ShowGenerationDetailsToggle />
        </View>
        <Text style={[styles.heading, { color: colors.text }]}>What the switch shows</Text>
        {ITEMS.map((item) => (
          <Text key={item} style={[styles.item, { color: colors.textSecondary }]}>{`• ${item}`}</Text>
        ))}
        <Text style={[styles.note, { color: colors.textMuted }]} testID="usage-details-note">
          These details are for tuning and support. They never leave this device on their own.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md },
  lead: { ...TYPOGRAPHY.body },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md },
  heading: { ...TYPOGRAPHY.h3 },
  item: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
});

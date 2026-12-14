/** The How-to page: the same steps the how_to tool gives the agent, with the commands ready to copy. */
import React from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { FONTS, SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { HOW_TO_TOPICS } from './howToGuide';

export const HowToScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="How-to" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} testID="howto-screen">
        {HOW_TO_TOPICS.map((t) => (
          <View key={t.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`howto-${t.id}`}>
            <Text style={[styles.heading, { color: colors.text }]}>{t.title}</Text>
            {t.steps.map((s, i) => <Text key={s} style={[styles.text, { color: colors.textSecondary }]}>{i + 1}. {s}</Text>)}
            {t.commands ? (
              <>
                <Text style={[styles.mono, { color: colors.text, borderColor: colors.border }]} selectable>{t.commands}</Text>
                <Button title="Copy commands" size="small" variant="outline" onPress={() => Clipboard.setString(t.commands ?? '')} />
              </>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.h3 },
  text: { ...TYPOGRAPHY.bodySmall },
  mono: { ...TYPOGRAPHY.meta, fontFamily: FONTS.mono, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, marginTop: SPACING.xs },
});

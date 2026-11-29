import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Card } from '../components/Card';
import { Fold } from '../components/Fold';
import { ScreenHeader } from '../components/ScreenHeader';
import { useArtifacts } from '../artifacts/store';
import { BUILTIN_TOOLS } from './builtin';
import { ToolCard } from './ToolCard';

/** The tools the AI can call: the ones the AI made for the person (which they can switch off, change or delete) and the ones that come with Atlas. */
export const AIToolsScreen: React.FC = () => {
  const { colors } = useTheme();
  const artifacts = useArtifacts((s) => s.artifacts);
  const mine = artifacts.filter((a) => a.kind === 'tool');
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="AI tools" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>The AI uses tools for exact calculations instead of guessing, and can write a small tool when none fits, test it and keep it. Tools only calculate: they cannot read your files unless you allow it for one request, and they have no network.</Text>
        <Text style={text}>Made for you ({mine.length})</Text>
        {mine.length === 0 && <Card style={styles.card} testID="ai-tools-empty"><Text style={meta}>None yet. Ask the AI, for example: "Make me a tool that works out the tip and each person's share of a restaurant bill."</Text></Card>}
        {mine.map((a) => <ToolCard key={a.id} artifact={a} />)}
        <Fold title={`Built in (${BUILTIN_TOOLS.length})`} testID="ai-tools-builtin">
          {BUILTIN_TOOLS.map((t) => (
            <View key={t.name} style={styles.built} testID={`builtin-${t.name}`}>
              <Text style={text}>{t.name}</Text>
              <Text style={meta}>{t.description}</Text>
            </View>
          ))}
        </Fold>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  card: { gap: SPACING.sm },
  built: { paddingVertical: SPACING.sm },
});

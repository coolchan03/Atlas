import React, { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useWideLayout } from '../hooks/useWideLayout';
import { MemoryManager } from '../components/MemoryManager';
import { AboutImportCard } from '../components/AboutImportCard';
import { AutofillFields } from './AutofillScreen';
import { JournalSection } from '../components/settings/JournalSection';
import { ABOUT_FIELDS, useAboutMe } from '../stores/aboutMeStore';
import { useAppStore } from '../stores/appStore';
import type { AiStyle } from '../services/aiStyle';
import { Button } from '../components/Button';
import { forgetEverythingAboutMe, forgetSummary, whatWouldBeForgotten } from '../stores/forgetMe';

/**
 * One place for what Atlas knows about you: the About you fields, standing instructions, saved memories,
 * and the autofill details for web forms. It used to be split between Appearance and a separate Autofill screen.
 */
export const AboutYouScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(920);
  const about = useAboutMe(st => st.about);
  const setAbout = useAboutMe(st => st.setField);
  const settings = useAppStore(s => s.settings);
  const updateSettings = useAppStore(s => s.updateSettings);
  const ai: AiStyle = settings.aiStyle ?? {};
  const setAi = (patch: Partial<AiStyle>) => updateSettings({ aiStyle: { ...ai, ...patch } });
  const [forgotten, setForgotten] = useState<string | null>(null);
  /** One button for everything Atlas keeps about you, after a confirm step that says what goes and what stays. */
  const forgetAll = () => Alert.alert('Forget everything about you?', forgetSummary(whatWouldBeForgotten()), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Forget everything', style: 'destructive', onPress: () => {
      forgetEverythingAboutMe();
      setForgotten('Done. Atlantis no longer has anything saved about you on this device.');
    } },
  ]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']} testID="about-you-screen">
      <ScreenHeader title="About you" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, wide.column]}>
        <Text style={styles.note}>Every chat knows this, so you do not have to repeat it. Fill in only what you want; each box is optional.</Text>
        {ABOUT_FIELDS.map(f => (
          <View key={f.key}>
            <Text style={styles.label}>{f.label}</Text>
            <TextInput testID={`about-${f.key}`} accessibilityLabel={f.label} value={about[f.key]} onChangeText={v => setAbout(f.key, v)}
              placeholder={f.placeholder} placeholderTextColor={colors.textMuted} multiline={f.multiline} style={styles.input} />
          </View>
        ))}
        <Text style={styles.label}>Always remember (standing instructions)</Text>
        <TextInput testID="ai-custom" accessibilityLabel="Always remember instructions" value={ai.custom ?? ''} onChangeText={custom => setAi({ custom: custom.slice(0, 1200) })}
          placeholder="e.g. Use metric units. I am studying nursing. Call me Sam."
          placeholderTextColor={colors.textMuted} multiline style={styles.input} />
        <AboutImportCard />
        <MemoryManager />
        <JournalSection />
        <AutofillFields />
        <Text style={styles.label}>Start fresh</Text>
        <Text style={styles.note}>Removes every saved fact, your About you answers, what your helpers remember, your standing instructions, counselor notes and autofill details. Chats, documents, the journal and files stay.</Text>
        <Button title="Forget everything about me" variant="outline" onPress={forgetAll} testID="forget-everything" />
        {!!forgotten && <Text style={styles.note} testID="forget-everything-done">{forgotten}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label, color: colors.textSecondary, marginTop: SPACING.md, marginBottom: SPACING.sm, textTransform: 'uppercase' as const },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  input: {
    ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md,
    minHeight: 44, textAlignVertical: 'top' as const,
  },
});


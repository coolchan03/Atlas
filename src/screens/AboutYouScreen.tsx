import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { MemoryManager } from '../components/MemoryManager';
import { AboutImportCard } from '../components/AboutImportCard';
import { AutofillFields } from './AutofillScreen';
import { JournalSection } from '../components/settings/JournalSection';
import { ABOUT_FIELDS, useAboutMe } from '../stores/aboutMeStore';
import { useAppStore } from '../stores/appStore';
import type { AiStyle } from '../services/aiStyle';

/**
 * One place for what Atlas knows about you: the About you fields, standing instructions, saved memories,
 * and the autofill details for web forms. It used to be split between Appearance and a separate Autofill screen.
 */
export const AboutYouScreen: React.FC = () => {
  const { colors } = useTheme();
  const about = useAboutMe(st => st.about);
  const setAbout = useAboutMe(st => st.setField);
  const settings = useAppStore(s => s.settings);
  const updateSettings = useAppStore(s => s.updateSettings);
  const ai: AiStyle = settings.aiStyle ?? {};
  const setAi = (patch: Partial<AiStyle>) => updateSettings({ aiStyle: { ...ai, ...patch } });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="about-you-screen">
      <ScreenHeader title="About you" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>Every chat knows this, so you do not have to repeat it. Fill in only what you want; each box is optional.</Text>
        {ABOUT_FIELDS.map(f => (
          <View key={f.key}>
            <Text style={styles.label}>{f.label}</Text>
            <TextInput testID={`about-${f.key}`} value={about[f.key]} onChangeText={v => setAbout(f.key, v)}
              placeholder={f.placeholder} placeholderTextColor={colors.textMuted} multiline={f.multiline} style={styles.input} />
          </View>
        ))}
        <Text style={styles.label}>Always remember (standing instructions)</Text>
        <TextInput testID="ai-custom" value={ai.custom ?? ''} onChangeText={custom => setAi({ custom: custom.slice(0, 1200) })}
          placeholder="e.g. Use metric units. I am studying nursing. Call me Sam."
          placeholderTextColor={colors.textMuted} multiline style={styles.input} />
        <AboutImportCard />
        <MemoryManager />
        <JournalSection />
        <AutofillFields />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label, marginTop: SPACING.md, marginBottom: SPACING.sm, textTransform: 'uppercase' },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: 44, textAlignVertical: 'top' },
});

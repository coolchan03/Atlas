import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useAboutMe } from '../stores/aboutMeStore';
import { aboutFromResume } from './aboutFromResume';
import { missingKeywords } from './tailor';
import { ResumeFilesCard } from './ResumeFilesCard';
import { ResumeChangesCard } from './ResumeChangesCard';
import { tailorResume } from './tailorResume';
import { useResumeFiles } from './resumeStore';
import { ErrorState } from '../components/ErrorState';

/**
 * Resume tools on the phone: upload a resume or CV once and it is read straight away, see what should change and have it
 * made, see which keywords from a job posting it lacks, tailor it to a posting, and copy the name and title into "About me".
 * The text is never shown in a box. It stays in Atlas unless the active model is a remote server.
 */
export const ResumeToolsScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const setField = useAboutMe((s) => s.setField);
  const files = useResumeFiles((s) => s.files);
  const inUseId = useResumeFiles((s) => s.inUseId);
  const setInUse = useResumeFiles((s) => s.setInUse);
  const selected = files.find((f) => f.id === inUseId) ?? files[0];
  const [posting, setPosting] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [tailoring, setTailoring] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const missing = selected && posting.trim() ? missingKeywords(selected.text, posting) : [];

  const tailor = async () => {
    if (!selected) return;
    setTailoring(true); setTailorError(null); setCopied(null);
    try {
      await tailorResume({ resumeText: selected.text, posting, baseName: selected.name, kind: selected.kind });
      setCopied('Saved a tailored copy as a new file above. Use Save to Downloads to upload it on the job site.');
    } catch (e) { setTailorError(e instanceof Error ? e.message : 'Tailoring failed. Try again.'); }
    finally { setTailoring(false); }
  };

  const useInAbout = () => {
    if (!selected) return;
    const read = aboutFromResume(selected.text);
    if (read.name) setField('name', read.name);
    if (read.work) setField('work', read.work);
    setCopied([read.name, read.work].filter(Boolean).join(', ') || 'Nothing could be read from this resume.');
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
      <ScreenHeader title="Resume tools" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} testID="resume-tools-screen">
        <ResumeFilesCard selectedId={selected?.id ?? null} onSelect={(f) => { setInUse(f.id); setCopied(null); setTailorError(null); }} />
        <ResumeChangesCard file={selected} />
        <Text style={styles.label}>Job posting (optional)</Text>
        <TextInput accessibilityLabel="Job posting" style={[styles.input, styles.multi]} value={posting} onChangeText={setPosting} multiline testID="resume-posting" />
        <Button title={tailoring ? 'Tailoring' : 'Tailor to this posting'} onPress={tailor} disabled={tailoring || !selected || !posting.trim()} testID="resume-tailor" />
        {tailorError ? <ErrorState message={tailorError} retry={{ onPress: tailor, disabled: tailoring }} testID="resume-tailor-error" /> : null}
        <Button title="Use name and title in About me" onPress={useInAbout} disabled={!selected} testID="resume-use-about" />
        {copied ? <Text style={styles.text} testID="resume-copied">{copied}</Text> : null}
        {missing.length > 0 ? (
          <View style={styles.section} testID="resume-findings">
            <Text style={styles.title}>Keywords from the posting not in the resume</Text>
            <Text style={styles.text} testID="resume-missing">{missing.join(', ')}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 120, textAlignVertical: 'top' as const },
  section: { gap: SPACING.xs, marginTop: SPACING.md },
  title: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
});

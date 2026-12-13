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
import { reviewResume } from './review';
import { missingKeywords } from './tailor';
import { ResumeFilesCard } from './ResumeFilesCard';
import { tailorResume } from './tailorResume';
import type { ResumeKind } from './resumeStore';
import { ErrorState } from '../components/ErrorState';

/**
 * Resume tools on the phone: upload a resume or CV once and keep it, check a resume for missing sections and unquantified bullets, see which keywords from a job
 * posting it lacks, and copy the name and title into "About me". Nothing is sent anywhere.
 */
export const ResumeToolsScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const setField = useAboutMe((s) => s.setField);
  const [resume, setResume] = useState('');
  const [posting, setPosting] = useState('');
  const [findings, setFindings] = useState<string[] | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [source, setSource] = useState<{ name: string; kind: ResumeKind }>({ name: 'Resume', kind: 'resume' });
  const [tailoring, setTailoring] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);

  const check = () => {
    setFindings(reviewResume(resume));
    setMissing(posting.trim() ? missingKeywords(resume, posting) : []);
    setCopied(null);
  };

  const tailor = async () => {
    setTailoring(true); setTailorError(null); setCopied(null);
    try {
      await tailorResume({ resumeText: resume, posting, baseName: source.name, kind: source.kind });
      setCopied('Saved a tailored copy as a new file above. Use Save to Downloads to upload it on the job site.');
    } catch (e) { setTailorError(e instanceof Error ? e.message : 'Tailoring failed. Try again.'); }
    finally { setTailoring(false); }
  };

  const useInAbout = () => {
    const read = aboutFromResume(resume);
    if (read.name) setField('name', read.name);
    if (read.work) setField('work', read.work);
    setCopied([read.name, read.work].filter(Boolean).join(', ') || 'Nothing could be read from this resume.');
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
      <ScreenHeader title="Resume tools" />
      <ScrollView contentContainerStyle={styles.body} testID="resume-tools-screen">
        <ResumeFilesCard onUse={(f) => { setResume(f.text); setSource({ name: f.name, kind: f.kind }); setFindings(null); setCopied(null); }} />
        <Text style={styles.label}>Resume or CV text</Text>
        <TextInput style={[styles.input, styles.multi]} value={resume} onChangeText={setResume} multiline testID="resume-text" />
        <Text style={styles.label}>Job posting (optional)</Text>
        <TextInput style={[styles.input, styles.multi]} value={posting} onChangeText={setPosting} multiline testID="resume-posting" />
        <Button title="Check resume" onPress={check} testID="resume-check" />
        <Button title={tailoring ? 'Tailoring' : 'Tailor to this posting'} onPress={tailor} disabled={tailoring || !resume.trim() || !posting.trim()} testID="resume-tailor" />
        {tailorError ? <ErrorState message={tailorError} retry={{ onPress: tailor, disabled: tailoring }} testID="resume-tailor-error" /> : null}
        <Button title="Use name and title in About me" onPress={useInAbout} testID="resume-use-about" />
        {copied ? <Text style={styles.text} testID="resume-copied">{copied}</Text> : null}
        {findings ? (
          <View style={styles.section} testID="resume-findings">
            <Text style={styles.title}>Review</Text>
            {findings.length === 0 ? <Text style={styles.text}>No problems found.</Text> : null}
            {findings.map((f) => <Text key={f} style={styles.text}>{`- ${f}`}</Text>)}
            {missing.length > 0 ? (
              <>
                <Text style={styles.title}>Keywords from the posting not in the resume</Text>
                <Text style={styles.text} testID="resume-missing">{missing.join(', ')}</Text>
              </>
            ) : null}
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

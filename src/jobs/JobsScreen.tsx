/**
 * Job applications: paste a posting to save it, then work on each one in its kit (company brief, tailored resume, cover
 * letter, interview practice). Follow-ups that are due come first. Everything stays on the device.
 */
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { LeadsCard } from '../leads/LeadsCard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { followUpsDue, isOpen, jobLine, newJob } from './jobs';
import { useJobs } from './jobStore';
import { JobDetail } from './JobDetail';
import { JobPreferencesCard } from './JobPreferencesCard';
import { JobSearchAssistant } from './JobSearchAssistant';
import { JobExperienceCard } from './JobExperienceCard';
import { JobPipelineCard } from './JobPipelineCard';
import { ResumeFilesCard } from '../resume/ResumeFilesCard';
import { useResumeFiles } from '../resume/resumeStore';

export const JobsScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const jobs = useJobs((s) => s.jobs);
  const inUseId = useResumeFiles((s) => s.inUseId);
  const setInUse = useResumeFiles((s) => s.setInUse);
  const [posting, setPosting] = useState('');
  const [link, setLink] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = Date.now();
  const due = new Set(followUpsDue(jobs, now).map((j) => j.id));
  const ordered = [...jobs].sort((a, b) => Number(due.has(b.id)) - Number(due.has(a.id)) || Number(isOpen(b)) - Number(isOpen(a)) || b.updatedAt - a.updatedAt);

  const save = () => {
    const job = newJob({ posting, link });
    if (!useJobs.getState().add(job)) { setError('The list is full. Remove some jobs first.'); return; }
    setPosting(''); setLink(''); setError(null); setOpen(job.id);
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Job applications" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" testID="jobs-screen">
        <ResumeFilesCard selectedId={inUseId ?? null} onSelect={(f) => setInUse(f.id)} />
        <JobPreferencesCard />
        <JobSearchAssistant />
        <JobExperienceCard />
        <LeadsCard />
        <Text style={styles.hint}>Paste a job posting to start its kit: research the company, tailor your resume, draft a cover letter and practise the interview. Atlantis never applies or sends anything unless you allow it for that site.</Text>
        <TextInput value={posting} onChangeText={setPosting} multiline placeholder="Paste the job posting" style={[styles.input, styles.multi]} accessibilityLabel="Job posting" testID="jobs-posting" />
        <TextInput value={link} onChangeText={setLink} placeholder="Link to the posting (optional)" autoCapitalize="none" style={styles.input} accessibilityLabel="Link" testID="jobs-link" />
        <Button title="Save this job" onPress={save} disabled={!posting.trim()} testID="jobs-save" />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {ordered.length === 0 ? <EmptyState icon="briefcase" title="No jobs saved yet" body="Paste a posting above. Follow-up reminders start when you mark it applied." testID="jobs-empty" /> : null}
        {ordered.map((j) => (
          <View key={j.id} style={styles.card} testID={`job-${j.id}`}>
            <TouchableOpacity onPress={() => setOpen(open === j.id ? null : j.id)} accessibilityRole="button" accessibilityState={{ expanded: open === j.id }} testID={`job-open-${j.id}`}>
              <Text style={styles.name}>{j.title} at {j.company}</Text>
              <Text style={styles.meta}>{jobLine(j, now)}</Text>
              {due.has(j.id) ? <Text style={styles.due} testID={`job-due-${j.id}`}>A follow-up is due.</Text> : null}
            </TouchableOpacity>
            {open === j.id ? <JobDetail job={j} /> : null}
          </View>
        ))}
        <JobPipelineCard />
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md },
  multi: { minHeight: 110, textAlignVertical: 'top' as const },
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  due: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});

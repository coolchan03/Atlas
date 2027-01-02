/**
 * One job's application kit: its stage, the company brief, the tailored resume, the cover letter, and the way into a mock
 * interview or a resume roast. Everything here is a draft for the person; Atlantis never applies or sends
 * anything unless the person allows it for that site.
 */
import React, { useState } from 'react';
import { Alert, Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useAboutMe } from '../stores/aboutMeStore';
import { useResumeFiles } from '../resume/resumeStore';
import { draftTailoredResume, rewrittenTitle, saveRewrittenResume } from '../resume/tailorResume';
import type { ResumeKind } from '../resume/resumeStore';
import { JOB_STAGES, practiceNotes, resumeRoastJobNotes, type Job } from './jobs';
import { resumeRoastSeedFromJob } from '../roundtable/resumeRoast';
import { buildIntroDraft } from './outreachDraft';
import { useJobs } from './jobStore';
import { researchCompany, writeCoverLetter } from './jobWriting';
import { JobResearchCard } from './JobResearchCard';
import { JobBehavioralCard } from './JobBehavioralCard';
import { JobApplicationCard } from './JobApplicationCard';
import { JobInterviewCard } from './JobInterviewCard';
import { browserService, normalizeBrowseUrl } from '../services/browser/browserService';

type Busy = 'research' | 'tailor' | 'letter' | 'open' | null;

export const JobDetail: React.FC<{ job: Job }> = ({ job }) => {
  const styles = useThemedStyles(createStyles);
  const nav = useNavigation<any>();
  const files = useResumeFiles((s) => s.files);
  const name = useAboutMe((s) => s.about.name);
  const { update, stage, remove } = useJobs.getState();
  const [busy, setBusy] = useState<Busy>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tailored, setTailored] = useState<{ text: string; baseName: string; kind: ResumeKind } | null>(null);
  // The job's saved resume, or the first one when none is saved yet or the saved one was removed.
  const inUseId = useResumeFiles((s) => s.inUseId);
  const resume = files.find((f) => f.id === job.resumeId) ?? files.find((f) => f.id === inUseId) ?? files[0];
  const resumeId = resume?.id;
  const pickResume = (id: string) => update(job.id, { resumeId: id });
  /** Asks before replacing something already written for this job. */
  const confirmReplace = (what: string, has: boolean, go: () => void) => {
    if (!has) { go(); return; }
    Alert.alert(`Replace the ${what}?`, `The ${what} below and any edits to it will be replaced.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'destructive', onPress: go }]);
  };
  const confirmRemove = () => Alert.alert('Remove this job?', `${job.title} at ${job.company}, with its brief, letter and notes, will be removed.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => remove(job.id) }]);

  const run = async (kind: Exclude<Busy, null>, work: () => Promise<string>) => {
    setBusy(kind); setNote(null);
    try { setNote(await work()); } catch (e) { setNote(e instanceof Error ? e.message : 'That did not work. Try again.'); } finally { setBusy(null); }
  };
  const draftFollowUp = () => {
    const draft = buildIntroDraft({ yourName: name || 'Your name', role: job.title, company: job.company, addressSource: job.link ? `From ${job.link}` : undefined });
    Clipboard.setString(draft.body);
    setNote('Draft copied. Read it and send it yourself. Nothing is sent from the app.');
  };
  const research = () => confirmReplace('company brief', !!job.companyBrief, () => run('research', async () => { update(job.id, { companyBrief: await researchCompany(job) }); return 'Company brief added below. Check the sources before you rely on it.'; }));
  const tailor = () => run('tailor', async () => {
    if (!resume) throw new Error('Add a resume in Resume tools first.');
    const text = await draftTailoredResume({ resumeText: resume.text, posting: job.posting });
    setTailored({ text, baseName: `${resume.name} - ${job.company}`, kind: resume.kind });
    return 'Read the tailored draft below. Nothing is saved until you choose Save.';
  });
  const saveTailored = () => run('tailor', async () => {
    if (!tailored) throw new Error('Tailor the resume first.');
    const id = await saveRewrittenResume(rewrittenTitle(tailored.baseName, 'tailored'), tailored.kind, tailored.text);
    update(job.id, { resumeId: id });
    setTailored(null);
    return 'Saved to Resume tools. Read it before you send it: it uses only what your resume says.';
  });
  const letter = () => confirmReplace('cover letter', !!job.coverLetter, () => run('letter', async () => {
    if (!resume) throw new Error('Add a resume in Resume tools first.');
    update(job.id, { coverLetter: await writeCoverLetter(job, resume.text, name ?? '') });
    return 'Cover letter drafted below. Copy it, then fill in anything in [brackets] before you send it.';
  }));
  const practise = (formatId: string) => {
    const base = { formatId, topic: `${job.title} at ${job.company}` };
    if (formatId === 'resume-roast') {
      nav.navigate('Roundtable', {
        ...base,
        notes: resumeRoastJobNotes(job),
        resumeRoastSeed: resumeRoastSeedFromJob(job, resume?.id ?? ''),
      });
      return;
    }
    nav.navigate('Roundtable', { ...base, notes: practiceNotes(job, resume?.text ?? '') });
  };
  const openPosting = async () => {
    if (!job.link) return;
    setBusy('open'); setNote(null);
    try {
      await browserService.open(normalizeBrowseUrl(job.link), (url) => nav.navigate('Browser', { url }));
      setNote('Opened the posting in the browser. Use Auto-fill in browser below to fill every known field and save all missing questions together.');
    } catch (e) { setNote(e instanceof Error ? e.message : 'The browser could not open that link.'); }
    finally { setBusy(null); }
  };

  return (
    <View style={styles.box} testID={`job-detail-${job.id}`}>
      <View style={styles.chips}>
        {JOB_STAGES.map((s) => (
          <TouchableOpacity key={s.id} onPress={() => stage(job.id, s.id)} accessibilityRole="radio" accessibilityState={{ selected: job.stage === s.id }} style={[styles.chip, job.stage === s.id && styles.chipOn]} testID={`job-stage-${s.id}`}>
            <Text style={job.stage === s.id ? styles.chipTextOn : styles.chipText}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {job.followUpAt ? <Text style={styles.meta} testID="job-follow-up">Follow up on {new Date(job.followUpAt).toDateString()}. A reminder comes that morning.</Text> : null}
      <Text style={styles.label}>Resume to use</Text>
      {files.length ? (
        <View style={styles.chips}>
          {files.map((f) => (
            <TouchableOpacity key={f.id} onPress={() => pickResume(f.id)} accessibilityRole="radio" accessibilityState={{ selected: f.id === resumeId }} style={[styles.chip, f.id === resumeId && styles.chipOn]} testID={`job-resume-${f.id}`}>
              <Text style={f.id === resumeId ? styles.chipTextOn : styles.chipText} numberOfLines={1}>{f.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : <Text style={styles.meta} testID="job-no-resume">No resume saved yet. Add one in Resume tools.</Text>}
      {job.link ? <Button title={busy === 'open' ? 'Opening' : 'Open the posting in the browser'} variant="outline" onPress={openPosting} disabled={!!busy} testID="job-open-link" /> : null}
      <Button title={busy === 'research' ? 'Researching' : 'Research the company'} onPress={research} disabled={!!busy} testID="job-research" />
      <Button title="Draft a follow-up" variant="outline" onPress={draftFollowUp} testID="job-draft-follow-up" />
      <Button title={busy === 'tailor' ? 'Tailoring' : 'Tailor my resume'} onPress={tailor} disabled={!!busy || !resume} testID="job-tailor" />
      <Button title={busy === 'letter' ? 'Writing' : 'Write a cover letter'} onPress={letter} disabled={!!busy || !resume} testID="job-letter" />
      <Button title="Practise the interview" variant="outline" onPress={() => practise('mock-interview')} testID="job-interview" />
      <Button title="Roast my resume" variant="outline" onPress={() => practise('resume-roast')} disabled={!resume} testID="job-roast" />
      <Button title="Practise salary talk" variant="outline" onPress={() => practise('salary-talk')} testID="job-salary" />
      {note ? <Text style={styles.meta} testID="job-note">{note}</Text> : null}
      {tailored ? (
        <View style={styles.box} testID="job-tailor-draft">
          <Text style={styles.label}>Tailored draft (not saved)</Text>
          <Text style={styles.meta}>{tailored.text}</Text>
          <Button title="Save this copy" onPress={saveTailored} disabled={!!busy} testID="job-tailor-save" />
          <Button title="Discard" variant="outline" onPress={() => setTailored(null)} testID="job-tailor-discard" />
        </View>
      ) : null}
      {job.companyBrief ? (
        <>
          <Text style={styles.label}>About {job.company}</Text>
          <Text style={styles.text} selectable testID="job-brief">{job.companyBrief}</Text>
        </>
      ) : null}
      {job.coverLetter !== undefined ? (
        <>
          <Text style={styles.label}>Cover letter</Text>
          <Text style={styles.text} selectable testID="job-letter-text">{job.coverLetter}</Text>
          <Button title="Copy cover letter" variant="outline" onPress={() => { Clipboard.setString(job.coverLetter ?? ''); setNote('Cover letter copied.'); }} testID="job-letter-copy" />
        </>
      ) : null}
      <Text style={styles.label}>Notes</Text>
      <TextInput value={job.notes} onChangeText={(t) => update(job.id, { notes: t.slice(0, 4000) })} multiline style={[styles.input, styles.multi]} placeholder="Who you spoke to, what they said" accessibilityLabel="Notes" testID="job-notes" />
      <JobResearchCard job={job} />
      <JobBehavioralCard job={job} />
      <JobApplicationCard job={job} />
      <JobInterviewCard job={job} />
      <TouchableOpacity onPress={confirmRemove} accessibilityRole="button" accessibilityLabel={`Remove ${job.title} at ${job.company}`} testID="job-remove">
        <Text style={styles.meta}>Remove this job</Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm, marginTop: SPACING.sm },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 14, borderWidth: 1, borderColor: colors.border, maxWidth: 220 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 120, textAlignVertical: 'top' as const },
});

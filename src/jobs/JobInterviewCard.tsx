/**
 * Interview preparation for one job: reopens the exact submitted resume, cover letter and answers, appends
 * fresh employer research without rewriting the submission, and builds the briefing, likely questions,
 * technical practice, interviewer questions, salary notes, voice mock and thank-you draft. Sending is separate.
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useResumeFiles } from '../resume/resumeStore';
import { useJobPreferences } from './jobPreferences';
import { useJobAssistant } from './assistant/assistantStore';
import { createAssistantStyles } from './assistantUi';
import { briefToResearchSnapshot } from './assistant/applicationProfile';
import { currentResumeSnapshot, interviewSnapshotForJob } from './assistant/applicationSnapshots';
import { buildInterviewPack, openInterviewPrep, refreshEmployerResearch, type InterviewPack } from './assistant/interview';
import type { Job } from './jobs';
import { localDay } from '../utils/localDay';

const numeric = (value: string | undefined): number | undefined => {
  const parsed = Number(String(value ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const PackView: React.FC<{ pack: InterviewPack; onRefresh: () => void }> = ({ pack, onRefresh }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const answerCount = Object.keys(pack.usesSubmission.answerVersions).length;
  const notices = pack.notices.join(' ');
  const technical = pack.technicalPractice.map((item) => item.prompt).join(' ');
  return (
    <View style={styles.divider} testID="job-interview-pack">
      <Text style={styles.hint} testID="job-interview-uses">
        Uses submission {pack.usesSubmission.confirmationRef} · submitted {localDay(pack.usesSubmission.submittedAt)} · resume {pack.usesSubmission.resumeVersion} · cover letter {pack.usesSubmission.coverLetterVersion || 'none'} · {answerCount} answer version{answerCount === 1 ? '' : 's'}.
      </Text>
      {notices ? <Text style={styles.error} testID="job-interview-notices">{notices}</Text> : null}
      <Text style={styles.label}>Company briefing</Text>
      <Text style={styles.bodySecondary} selectable testID="job-interview-brief">{pack.companyBriefing}</Text>
      <Text style={styles.label}>Likely questions and evidence answers</Text>
      {pack.likelyQuestions.map((item, index) => (
        <Text key={index} style={styles.body} testID={`job-interview-question-${index}`}>
          {item.question} ({item.kind})
          {item.evidenceAnswer ? `\nEvidence from the submitted answer: ${item.evidenceAnswer}` : ''}
          {item.sourceNote ? `\nSource: ${item.sourceNote}` : ''}
          {item.followUps.length ? `\nFollow-ups: ${item.followUps.join(' ')}` : ''}
        </Text>
      ))}
      <Text style={styles.label}>Technical practice</Text>
      <Text style={styles.bodySecondary} testID="job-interview-technical">{technical}</Text>
      <Text style={styles.label}>Questions for the interviewer</Text>
      <Text style={styles.bodySecondary} testID="job-interview-ask">{pack.questionsForInterviewer.join(' ')}</Text>
      <Text style={styles.label}>Salary discussion notes</Text>
      <Text style={styles.bodySecondary} testID="job-interview-salary">{pack.salaryNotes.note} {pack.salaryNotes.suggestedQuestion}</Text>
      <Text style={styles.label}>Voice mock</Text>
      <Text style={styles.bodySecondary} testID="job-interview-voice">{pack.voiceMock.note} {pack.voiceMock.turns.map((turn) => turn.question).join(' ')}</Text>
      <Text style={styles.label}>Thank-you draft (not sent)</Text>
      <Text style={styles.bodySecondary} selectable testID="job-interview-thank-you">{pack.thankYouDraft}</Text>
      <Text style={styles.hint} testID="job-interview-sending">{pack.sending.note}</Text>
      <Button title="Refresh employer research from the latest brief" variant="outline" size="small" onPress={onRefresh} testID="job-interview-refresh" />
    </View>
  );
};

export const JobInterviewCard: React.FC<{ job: Job }> = ({ job }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const app = useJobAssistant((s) => s.applications[job.id]);
  const allSubmissions = useJobAssistant((s) => s.submissions);
  const resumes = useResumeFiles((s) => s.files);
  const inUseId = useResumeFiles((s) => s.inUseId);
  const preferences = useJobPreferences((s) => s.preferences);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const snapshot = interviewSnapshotForJob({ job, submissions: allSubmissions, resumes, defaultResumeId: inUseId });
  const prep = app?.interviewPrep;
  const minimum = numeric(preferences.minimumPay);
  const pack = prep
    ? buildInterviewPack(prep, { postedPay: job.pay?.raw, ...(minimum !== undefined ? { approvedRange: { min: minimum } } : {}), marketSources: [] })
    : null;

  const openPrep = () => {
    setError(null); setMessage(null);
    if (!snapshot) { setError('Interview preparation needs a confirmed submission first. Record the real site confirmation, then open this card.'); return; }
    const state = useJobAssistant.getState();
    if (state.applications[job.id]?.interviewPrep) { setMessage('Interview preparation is already open for this submission.'); return; }
    const brief = state.briefs[job.id];
    const current = currentResumeSnapshot(resumes, job.resumeId, inUseId);
    const record = openInterviewPrep({
      snapshot, invitationAt: Date.now(),
      ...(brief ? { research: briefToResearchSnapshot(brief) } : {}),
      ...(current ? { currentResume: current } : {}),
    });
    state.setApplication(job.id, { interviewPrep: record });
    setMessage('Interview preparation opened from the exact submitted application and answers. A newer resume never replaces them.');
  };
  const refresh = () => {
    setError(null); setMessage(null);
    if (!prep) return;
    const brief = useJobAssistant.getState().briefs[job.id];
    if (!brief) { setMessage('Run employer research with sources first; the submitted record stays unchanged.'); return; }
    const next = refreshEmployerResearch(prep, briefToResearchSnapshot(brief), Date.now());
    useJobAssistant.getState().setApplication(job.id, { interviewPrep: next });
    setMessage('Employer research refreshed. The submitted application record was not rewritten.');
  };
  const title = prep ? 'Interview prep is open' : 'Open interview prep';
  const needSubmission = !snapshot;

  return (
    <View style={styles.card} testID="job-interview-card">
      <Text style={styles.title}>Interview preparation and follow-up</Text>
      <Text style={styles.hint}>Practice uses the exact submitted resume, cover letter and answers. New employer research is added to a history without rewriting them. Drafts only: Atlantis does not send messages.</Text>
      <Button title={title} onPress={openPrep} disabled={needSubmission || !!prep} testID="job-interview-open" />
      {needSubmission ? <Text style={styles.hint} testID="job-interview-needs-submission">No confirmed submission yet. Record a real confirmation reference first.</Text> : null}
      {error ? <Text style={styles.error} testID="job-interview-error">{error}</Text> : null}
      {message ? <Text style={styles.ok} testID="job-interview-message">{message}</Text> : null}
      {prep && pack ? <PackView pack={pack} onRefresh={refresh} /> : null}
    </View>
  );
};

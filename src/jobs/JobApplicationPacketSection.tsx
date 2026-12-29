/**
 * Auto-apply and reusable answer panel for one job. It shows every page question gathered in one
 * batch, the saved link and what was filled, and lets the person refine saved answers for reuse.
 */
import React, { useEffect, useState } from 'react';
import { Clipboard, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { createAssistantStyles } from './assistantUi';
import { answerValue, type AnswerBankEntry } from './assistant/applicationAnswers';
import type { ApplicationPacket, BatchQuestion } from './assistant/applicationPacket';
import { useResumeFiles } from '../resume/resumeStore';
import { rewrittenTitle, saveRewrittenResume } from '../resume/tailorResume';
import { useJobs } from './jobStore';
import type { Job } from './jobs';

interface PacketSectionProps {
  job: Job;
  packet?: ApplicationPacket;
  answerBank: AnswerBankEntry[];
  browserBusy: boolean;
  canAutoSubmit?: boolean;
  onBrowserFill: () => void;
  onBrowserSubmit?: () => void;
  onSaveAnswers: (answers: Record<string, string>, questions: BatchQuestion[]) => void;
  onRefineAnswer: (key: string, refined: string) => void;
  onRemoveAnswer: (key: string) => void;
}

function SavedAnswerRow({ entry, index, onRefine, onRemove }: {
  entry: AnswerBankEntry; index: number; onRefine: (value: string) => void; onRemove: () => void;
}) {
  const styles = useThemedStyles(createAssistantStyles);
  const current = answerValue(entry);
  const [text, setText] = useState(current);
  useEffect(() => { setText(current); }, [current, entry.key]);
  const changed = text.trim() !== current.trim();
  return (
    <View style={styles.divider} testID={`job-packet-saved-${index}`}>
      <Text style={styles.label}>{entry.label || entry.question}</Text>
      <Text style={styles.hint}>{entry.question}</Text>
      {entry.jobTitle || entry.url ? (
        <Text style={styles.hint}>{[entry.jobTitle ? `From ${entry.jobTitle}` : '', entry.url ?? ''].filter(Boolean).join(' · ')}</Text>
      ) : null}
      <TextInput value={text} onChangeText={setText} multiline style={[styles.input, styles.multi]}
        accessibilityLabel={`Saved answer for ${entry.label || entry.question}`} testID={`job-packet-refined-${index}`} />
      <View style={styles.row}>
        <Button title={changed ? 'Update refined answer' : 'Saved'} size="small" variant="outline" disabled={!changed || !text.trim()}
          onPress={() => onRefine(text)} testID={`job-packet-refine-${index}`} />
        <Button title="Remove" size="small" variant="ghost" onPress={onRemove} testID={`job-packet-remove-${index}`} />
      </View>
    </View>
  );
}

// eslint-disable-next-line complexity -- one panel keeps the packet status, batch questions, answer bank and resume together
export const JobApplicationPacketSection: React.FC<PacketSectionProps> = ({
  job, packet, answerBank, browserBusy, canAutoSubmit = false, onBrowserFill, onBrowserSubmit, onSaveAnswers, onRefineAnswer, onRemoveAnswer,
}) => {
  const styles = useThemedStyles(createAssistantStyles);
  const pageQuestions = (packet?.questions ?? []).filter((question) => question.fromPage);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [savingResume, setSavingResume] = useState(false);
  const [resumeNote, setResumeNote] = useState<string | null>(null);
  const resumes = useResumeFiles((state) => state.files);
  const inUseId = useResumeFiles((state) => state.inUseId);
  const baseResume = resumes.find((resume) => resume.id === job.resumeId) ?? resumes.find((resume) => resume.id === inUseId) ?? resumes[0];
  const saveRefinedResume = async () => {
    if (!packet?.refinedResume || !baseResume || savingResume) return;
    setSavingResume(true); setResumeNote(null);
    try {
      const title = rewrittenTitle(`${baseResume.name.replace(/\.[a-z0-9]+$/i, '')} - ${job.company}`, 'refined');
      const id = await saveRewrittenResume(title, baseResume.kind, packet.refinedResume);
      useJobs.getState().update(job.id, { resumeId: id });
      setResumeNote('Saved as a new resume in Resume tools and selected for this job. The original resume is unchanged.');
    } catch (cause) {
      setResumeNote(cause instanceof Error ? cause.message : 'The refined resume could not be saved.');
    } finally { setSavingResume(false); }
  };
  useEffect(() => {
    // Drop typed values for questions that are no longer outstanding.
    setAnswers((previous) => {
      const live = new Set(pageQuestions.map((question) => question.key));
      const next = Object.fromEntries(Object.entries(previous).filter(([key]) => live.has(key)));
      return Object.keys(next).length === Object.keys(previous).length ? previous : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packet?.updatedAt]);
  const answeredCount = pageQuestions.filter((question) => (answers[question.key] ?? '').trim()).length;
  const link = packet?.url ?? job.applicationUrl ?? job.link;
  const filled = packet?.filledFields ?? [];
  return (
    <View style={styles.divider} testID="job-app-packet">
      <Text style={styles.label}>Auto-apply in the browser</Text>
      <Text style={styles.hint}>
        Atlantis opens your saved posting link, fills every empty field it can from your resume, profile, research and saved answers,
        and saves all missing questions together. Answers are reused and refined for later forms and resumes. Uploads, passwords,
        signatures, attestations and sensitive disclosures stay for you. Auto-fill never presses Submit. Only the separate
        Submit automatically action, with Authorized automatic policy, standing authorization and every check passing, can press
        Submit; the result is recorded only with a real confirmation reference.
      </Text>
      <View style={styles.row}>
        <Button title={browserBusy ? 'Filling the form' : 'Auto-fill in browser'} size="small" onPress={onBrowserFill}
          disabled={browserBusy || !link} testID="job-app-browser-fill" />
        {onBrowserSubmit ? (
          <Button title={browserBusy ? 'Working' : 'Submit automatically'} size="small" variant="outline"
            onPress={onBrowserSubmit} disabled={browserBusy || !link || !canAutoSubmit} testID="job-app-browser-submit" />
        ) : null}
      </View>
      {!link ? <Text style={styles.hint} testID="job-app-packet-no-link">Add the posting link first so Atlantis can fill the form and keep the questions with it.</Text> : null}
      {packet ? (
        <Text style={styles.body} testID="job-app-packet-status">
          {`Packet: ${packet.status.replace(/_/g, ' ')} · ${packet.questions.length} open question${packet.questions.length === 1 ? '' : 's'} · ${filled.length} field${filled.length === 1 ? '' : 's'} filled`}
        </Text>
      ) : (
        <Text style={styles.hint} testID="job-app-packet-status">No packet yet. Auto-fill builds it and saves the link and questions.</Text>
      )}
      {link ? <Text style={styles.hint} testID="job-app-packet-link">Posting link saved: {link}</Text> : null}
      {filled.length ? <Text style={styles.hint} testID="job-app-filled-fields">Filled: {filled.map((field) => `${field.label} (${field.source})`).join(', ')}</Text> : null}
      {(packet?.message || packet?.lastError) ? (
        <Text style={packet?.lastError ? styles.error : styles.ok} testID="job-app-packet-message">{packet?.lastError ?? packet?.message}</Text>
      ) : null}
      {pageQuestions.length ? (
        <>
          <Text style={styles.label}>Form questions saved together ({pageQuestions.length})</Text>
          {pageQuestions.map((question, index) => (
            <View key={question.key} style={styles.divider} testID={`job-packet-question-${index}`}>
              <Text style={styles.label}>{question.label}</Text>
              <Text style={styles.hint}>{question.question}</Text>
              {question.options?.length ? <Text style={styles.hint}>Choices: {question.options.slice(0, 12).join(', ')}</Text> : null}
              <TextInput value={answers[question.key] ?? ''} onChangeText={(value) => setAnswers((prev) => ({ ...prev, [question.key]: value }))}
                multiline style={[styles.input, styles.multi]} placeholder="Type your confirmed answer once. It will be reused."
                accessibilityLabel={`Answer for ${question.label}`} testID={`job-packet-answer-${index}`} />
            </View>
          ))}
          <Button title={`Save all answers and refine (${answeredCount})`} size="small" disabled={answeredCount === 0}
            onPress={() => onSaveAnswers(answers, pageQuestions)} testID="job-packet-save" />
        </>
      ) : null}
      {packet?.refinedResume ? (
        <View style={styles.divider} testID="job-packet-refined-resume-box">
          <Text style={styles.label}>Refined resume from saved answers (original untouched)</Text>
          <Text style={styles.bodySecondary} selectable testID="job-packet-refined-resume">{packet.refinedResume}</Text>
          <View style={styles.row}>
            <Button title="Copy refined resume" size="small" variant="outline" onPress={() => { Clipboard.setString(packet.refinedResume ?? ''); }}
              testID="job-packet-copy-resume" />
            <Button title={savingResume ? 'Saving' : 'Save as a new resume'} size="small" disabled={savingResume || !baseResume}
              onPress={() => { void saveRefinedResume(); }} testID="job-packet-save-resume" />
          </View>
          {resumeNote ? <Text style={styles.hint} testID="job-packet-resume-note">{resumeNote}</Text> : null}
        </View>
      ) : null}
      <Text style={styles.label}>Saved answers reused across applications ({answerBank.length})</Text>
      <Text style={styles.hint}>Refine an answer once and future forms use the refined wording, fitted to each field's limit.</Text>
      {answerBank.length === 0 ? <Text style={styles.hint} testID="job-packet-bank-empty">No saved answers yet. Answers you type above or in the plan fields are saved automatically.</Text> : null}
      {answerBank.slice(-6).reverse().map((entry, index) => (
        <SavedAnswerRow key={entry.key} entry={entry} index={index}
          onRefine={(value) => onRefineAnswer(entry.key, value)}
          onRemove={() => onRemoveAnswer(entry.key)} />
      ))}
    </View>
  );
};

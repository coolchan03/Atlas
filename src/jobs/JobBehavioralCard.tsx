/**
 * Behavioral answer builder for one job: picks the competency from the job and employer research, uses only
 * confirmed stories, asks for a real example instead of inventing one, and keeps citations in the review pane.
 */
import React, { useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useJobAssistant } from './assistant/assistantStore';
import { createAssistantStyles } from './assistantUi';
import { buildBehavioralAnswer, type BehavioralAnswerResult } from './assistant/behavioral';
import { refineApplicationAnswer } from './assistant/applicationAnswers';
import { briefToAnswerResearch } from './assistant/applicationProfile';
import type { Job } from './jobs';

export const JobBehavioralCard: React.FC<{ job: Job }> = ({ job }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const brief = useJobAssistant((s) => s.briefs[job.id]);
  const useOnceExperience = useJobAssistant((s) => s.useOnceExperience);
  const [question, setQuestion] = useState('Tell me about a failure you experienced.');
  const [limitText, setLimitText] = useState('500');
  const [includeCitations, setIncludeCitations] = useState(false);
  const [result, setResult] = useState<BehavioralAnswerResult | null>(null);
  const [fullText, setFullText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const build = () => {
    setError(null); setMessage(null);
    if (!question.trim()) { setError('Type the interview question first.'); return; }
    const limit = Number(limitText);
    const fieldLimit = Number.isFinite(limit) && limit >= 40 ? Math.floor(limit) : 500;
    const state = useJobAssistant.getState();
    const experiences = [...state.experiences, ...(state.useOnceExperience ? [state.useOnceExperience] : [])];
    const next = buildBehavioralAnswer({
      job: { title: job.title, posting: job.posting },
      question: question.trim(),
      experiences,
      employerResearch: briefToAnswerResearch(brief),
      fieldLimit,
      includeCitationsInAnswer: includeCitations,
    });
    setResult(next);
    setFullText(next.answers?.full ?? '');
    if (next.status === 'needs_example') setMessage('No confirmed story fits yet. Answer the targeted question in the experience library first.');
  };
  const saveDraft = () => {
    if (!result || result.status !== 'answered' || !result.answers) return;
    useJobAssistant.getState().setApplication(job.id, {
      behavioral: {
        question: question.trim(), full: fullText, form: result.answers.form, spoken: result.answers.spoken,
        fieldLimit: result.answers.fieldLimit, ...(result.selected[0] ? { experienceId: result.selected[0].experience.id } : {}),
      },
    });
    useJobAssistant.getState().saveAnswer({
      question: question.trim(), label: 'Behavioral answer', fieldId: 'behavioral', kind: 'behavioral',
      answer: fullText.trim(),
      refinedAnswer: refineApplicationAnswer(fullText, { fieldLimit: result.answers.fieldLimit, kind: 'behavioral' }),
      jobId: job.id, jobTitle: job.title, url: job.applicationUrl ?? job.link,
    });
    setMessage('Saved to this job\'s application draft and reusable answer bank. It stays editable and nothing is sent.');
  };
  const saveStory = () => {
    if (!useOnceExperience) return;
    Alert.alert('Save this story for reuse?', 'It will stay in your experience library for future answers, with its restrictions.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save', onPress: () => { useJobAssistant.getState().addExperience(useOnceExperience); setMessage('Story saved to your experience library.'); } },
    ]);
  };
  const topIsUseOnce = !!result?.selected[0] && result.selected[0].experience.id === useOnceExperience?.id;

  return (
    <View style={styles.card} testID="job-behavioral-card">
      <Text style={styles.title}>Behavioral answers for this employer</Text>
      <Text style={styles.hint}>The competency comes from the job duties and employer research. Only confirmed stories are used. If you have no confirmed failure story, Atlantis asks a targeted question and invents nothing. Citations stay in the review pane unless you ask to include them.</Text>
      <TextInput value={question} onChangeText={setQuestion} style={styles.input} accessibilityLabel="Behavioral question" testID="job-answer-question" />
      <View style={styles.row}>
        <Text style={styles.label}>Field limit</Text>
        <TextInput value={limitText} onChangeText={setLimitText} keyboardType="numeric" style={[styles.inputSmall, styles.limitInput]} accessibilityLabel="Field character limit" testID="job-answer-limit" />
        <TouchableOpacity onPress={() => setIncludeCitations((value) => !value)} accessibilityRole="checkbox" accessibilityState={{ checked: includeCitations }}
          style={[styles.chip, includeCitations && styles.chipOn]} testID="job-answer-include-citations">
          <Text style={includeCitations ? styles.chipTextOn : styles.chipText}>Put citations in the answer</Text>
        </TouchableOpacity>
      </View>
      <Button title="Build answer" onPress={build} testID="job-answer-build" />
      {error ? <Text style={styles.error} testID="job-answer-error">{error}</Text> : null}
      {message ? <Text style={styles.ok} testID="job-answer-message">{message}</Text> : null}
      {result ? (
        <View style={styles.divider} testID="job-answer-result">
          <Text style={styles.body} testID="job-answer-guidance">Competency: {result.guidance.competencyLabel}. {result.fitExplanation}</Text>
          {result.status === 'needs_example' ? (
            <Text style={styles.body} testID="job-answer-follow-up">{result.questionForUser}</Text>
          ) : null}
          {result.status === 'answered' && result.answers ? (
            <>
              <Text style={styles.label}>Editable first-person answer</Text>
              <TextInput accessibilityLabel="Editable first-person answer" value={fullText} onChangeText={setFullText} multiline style={[styles.input, styles.multi]} testID="job-answer-full" />
              <Text style={styles.label}>Short form version (within {result.answers.fieldLimit} characters, {result.answers.withinLimit ? 'fits' : 'over limit'})</Text>
              <Text style={styles.bodySecondary} testID="job-answer-form">{result.answers.form}</Text>
              <Text style={styles.label}>Spoken interview version</Text>
              <Text style={styles.bodySecondary} testID="job-answer-spoken">{result.answers.spoken}</Text>
              <Text style={styles.label}>Review pane: citations</Text>
              <Text style={styles.hint} testID="job-answer-citations">
                {result.reviewPane.citations.length ? result.reviewPane.citations.map((item) => `[${item.kind}] ${item.label}${item.url ? ` — ${item.url}` : ''}${item.date ? ` (${item.date})` : ''}`).join('; ') : 'No employer research citations yet.'}
              </Text>
              <Text style={styles.label}>Personal facts behind each claim</Text>
              <Text style={styles.hint} testID="job-answer-facts">
                {result.reviewPane.supportingFacts.map((item) => `${item.claim}: ${item.fact}`).join('; ') || 'No supporting facts listed.'}
              </Text>
              {result.warnings.length ? <Text style={styles.error} testID="job-answer-warnings">{result.warnings.join(' ')}</Text> : null}
              <View style={styles.row}>
                <Button title="Use in application draft" size="small" onPress={saveDraft} testID="job-answer-save-draft" />
                {topIsUseOnce ? <Button title="Save this story for reuse" variant="outline" size="small" onPress={saveStory} testID="job-answer-save-story" /> : null}
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

/**
 * Real experience library: asks one targeted question at a time for missing details, keeps private client
 * details out, and saves a story for reuse only when the person chooses Save for future.
 */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useResumeFiles } from '../resume/resumeStore';
import { useAboutMe } from '../stores/aboutMeStore';
import { useJobAssistant } from './assistant/assistantStore';
import { createAssistantStyles } from './assistantUi';
import {
  EXPERIENCE_CATEGORIES, applyExperienceAnswer, extractKnownFacts, nextExperienceQuestion, type ExperienceEntry,
} from './assistant/experiences';
import { localDay } from '../utils/localDay';

const categoryLabel = (entry: ExperienceEntry): string => EXPERIENCE_CATEGORIES.find((item) => item.id === entry.category)?.label ?? entry.category;

const describeEntry = (entry: ExperienceEntry): string =>
  [entry.situation, entry.result].filter(Boolean).join(' → ').slice(0, 180) || entry.personalActions[0] || '(draft)';

const editableText = (entry: ExperienceEntry): string => [
  `Situation: ${entry.situation}`,
  `Responsibility: ${entry.responsibility}`,
  `Actions: ${entry.personalActions.join('; ')}`,
  `Result: ${entry.result}`,
  `Lesson: ${entry.lesson}`,
  ...(entry.confirmedNumbers.length ? [`Numbers: ${entry.confirmedNumbers.join('; ')}`] : []),
  ...(entry.restrictions.length ? [`Restrictions: ${entry.restrictions.join('; ')}`] : []),
].join('\n');

export const JobExperienceCard: React.FC = () => {
  const styles = useThemedStyles(createAssistantStyles);
  const experiences = useJobAssistant((s) => s.experiences);
  const experienceState = useJobAssistant((s) => s.experienceState);
  const resumeFiles = useResumeFiles((s) => s.files);
  const resumeInUseId = useResumeFiles((s) => s.inUseId);
  const about = useAboutMe((s) => s.about);
  const [answer, setAnswer] = useState('');
  const [privateOnly, setPrivateOnly] = useState(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resumeText = (resumeFiles.find((file) => file.id === resumeInUseId) ?? resumeFiles[0])?.text ?? '';
  const profileText = [about.work, about.notes].filter(Boolean).join('\n');
  const knownFacts = extractKnownFacts(resumeText, profileText);
  const question = nextExperienceQuestion({ entries: experiences, knownFacts, state: experienceState });

  const reset = () => { setAnswer(''); setFollowUp(null); setError(null); setCorrectingId(null); };
  const run = (action: 'skip' | 'correct' | 'use_once' | 'save') => {
    setError(null); setFollowUp(null); setMessage(null);
    if (!correctingId && !question) return;
    const existing = correctingId ? experiences.find((entry) => entry.id === correctingId) : undefined;
    const activeQuestion = question ?? {
      id: 'exp:correction', category: existing?.category ?? 'accomplishment', competency: 'accuracy_correction_review',
      text: 'Correct this saved story.', missing: 'situation', reason: 'Correction',
    };
    const outcome = applyExperienceAnswer({
      question: activeQuestion,
      answer,
      action,
      ...(existing ? { existing } : {}),
      correction: answer,
      now: Date.now(),
      privateByDefault: true,
      restrictions: privateOnly ? ['local only', 'do not share'] : [],
    }, experiences);
    if (outcome.errors.length) { setError(outcome.errors.join(' ')); return; }
    const store = useJobAssistant.getState();
    if (action === 'correct' && existing) {
      if (outcome.entry) store.addExperience(outcome.entry);
      setMessage('Story corrected. It stays in your library.');
      reset();
      return;
    }
    store.recordExperience(activeQuestion.id, action, {
      entries: outcome.entries, ...(outcome.entry ? { entry: outcome.entry } : {}),
      persisted: outcome.persisted, skipped: outcome.skipped,
    });
    if (outcome.skipped) { setMessage('Skipped. Atlantis will ask about another real situation.'); reset(); return; }
    if (outcome.followUp) setFollowUp(outcome.followUp);
    if (action === 'use_once') setMessage('Kept for this answer only. It is not saved to the library.');
    else if (outcome.missing.length) setMessage(`Saved. Still missing: ${outcome.missing.join(', ')}.`);
    else setMessage('Saved to your experience library. It is available for future answers.');
    setAnswer('');
    if (action === 'save') setCorrectingId(null);
  };

  return (
    <View style={styles.card} testID="job-experience-card">
      <Text style={styles.title}>Real experience library</Text>
      <Text style={styles.hint}>Facts come only from your resume, profile and answers. Stories stay on this device. Client names, e-mail, phone and account numbers are removed. Nothing is invented; a team result is kept apart from what you personally did. You have {experiences.length} saved stor{experiences.length === 1 ? 'y' : 'ies'}.</Text>
      {error ? <Text style={styles.error} testID="job-experience-error">{error}</Text> : null}
      {message ? <Text style={styles.ok} testID="job-experience-message">{message}</Text> : null}
      {followUp ? <Text style={styles.bodySecondary} testID="job-experience-follow-up">{followUp}</Text> : null}
      {question ? (
        <View style={styles.divider}>
          <Text style={styles.label}>One question at a time</Text>
          <Text style={styles.body} testID="job-experience-question">{question.text}</Text>
          <TextInput value={answer} onChangeText={setAnswer} multiline style={[styles.input, styles.multi]}
            placeholder="Situation; what you were responsible for; what you personally did; result; lesson" accessibilityLabel="Your real story" testID="job-experience-answer" />
          <View style={styles.chips}>
            <TouchableOpacity onPress={() => setPrivateOnly((value) => !value)} accessibilityRole="checkbox" accessibilityState={{ checked: privateOnly }}
              style={[styles.chip, privateOnly && styles.chipOn]} testID="job-experience-private">
              <Text style={privateOnly ? styles.chipTextOn : styles.chipText}>Local only (do not share in answers)</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.row}>
            <Button title="Save for future" size="small" onPress={() => run('save')} disabled={!answer.trim()} testID="job-experience-save" />
            <Button title="Use once" variant="outline" size="small" onPress={() => run('use_once')} disabled={!answer.trim()} testID="job-experience-once" />
            <Button title="Skip" variant="ghost" size="small" onPress={() => run('skip')} testID="job-experience-skip" />
          </View>
        </View>
      ) : (
        <Text style={styles.hint} testID="job-experience-complete">Every category has a confirmed story. You can correct a saved story below.</Text>
      )}
      {correctingId ? (
        <View style={styles.divider} testID="job-experience-correcting">
          <Text style={styles.label}>Correct this saved story</Text>
          <TextInput accessibilityLabel="Correct this saved story" value={answer} onChangeText={setAnswer} multiline style={[styles.input, styles.multi]} testID="job-experience-correct-answer" />
          <View style={styles.row}>
            <Button title="Save correction" size="small" onPress={() => run('correct')} disabled={!answer.trim()} testID="job-experience-correct-save" />
            <Button title="Cancel" variant="ghost" size="small" onPress={reset} testID="job-experience-correct-cancel" />
          </View>
        </View>
      ) : null}
      {experiences.slice(-4).reverse().map((entry) => (
        <View key={entry.id} style={styles.divider} testID={`job-experience-entry-${entry.id}`}>
          <Text style={styles.body}>{categoryLabel(entry)}: {describeEntry(entry)}</Text>
          <Text style={styles.hint}>{entry.restrictions.length ? `Restrictions: ${entry.restrictions.join('; ')}` : 'No extra restrictions'} · confirmed {localDay(entry.lastConfirmedAt)}</Text>
          <TouchableOpacity onPress={() => { setCorrectingId(entry.id); setAnswer(editableText(entry)); setMessage(null); setError(null); setFollowUp(null); }}
            accessibilityRole="button" testID={`job-experience-correct-${entry.id}`}>
            <Text style={styles.label}>Correct this story</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

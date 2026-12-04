import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useTopics } from '../topics/store';
import { missingAll } from '../topics/prepare';
import { useLongRuns } from '../longrun/store';
import { useProjectStore } from '../stores/projectStore';
import { saveCommutePack } from './actions';
import { overnightActions, planSteps } from './actions';
import { hasUnfinishedSteps, resumeOvernight, runOvernight, stopOvernight, useOvernight, type OvernightActions, type StepView } from './overnight';
import { scheduleOvernightPlan, type OvernightRepeat } from './scheduled';
import { useSchedule } from '../schedule/store';
import { describeTiming } from '../schedule/due';
import { alarmsAvailable, askForNotifications } from '../schedule/alarms';
import { useVacation, packKey } from '../vacation/store';
import type { RootStackParamList } from '../navigation/types';

export type VacationMode = RootStackParamList['VacationGame']['mode'];

const REPEATS: { id: OvernightRepeat; label: string }[] = [{ id: 'daily', label: 'Every day' }, { id: 'weekdays', label: 'Weekdays' }, { id: 'once', label: 'Once' }];

const STATE_TEXT: Record<StepView['state'], string> = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', skipped: 'Skipped' };

/** Picks what the app should do while it stays open, starts it, and stops it. The steps and status come from the overnight engine. */
export function OvernightCard({ actions = overnightActions, onPlayVacation }: { actions?: OvernightActions; onPlayVacation?: (language: string, mode: VacationMode) => void }) {
  const { colors } = useTheme();
  const view = useOvernight();
  const { status, steps } = view;
  const courses = useTopics((s) => s.courses).filter((c) => missingAll(c).length > 0);
  const pausedRuns = useLongRuns((s) => s.jobs).filter((j) => j.status === 'paused');
  const [briefing, setBriefing] = useState(true);
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const [longRunIds, setLongRunIds] = useState<string[]>([]);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [vacationLanguages, setVacationLanguages] = useState<string[]>([]);
  const [languageDraft, setLanguageDraft] = useState('');
  const packs = useVacation((s) => s.packs);
  const [packError, setPackError] = useState('');
  const [time, setTime] = useState('07:00');
  const [repeat, setRepeat] = useState<OvernightRepeat>('daily');
  const [scheduleError, setScheduleError] = useState('');
  const scheduled = useSchedule((s) => s.tasks).filter((t) => t.kind === 'overnight');
  const projects = useProjectStore((s) => s.projects);
  const running = status === 'running' || status === 'stopping';
  const nothingPicked = !briefing && !courseIds.length && !longRunIds.length && !projectIds.length && !vacationLanguages.length;
  const addLanguage = () => {
    const name = languageDraft.trim();
    if (name && !vacationLanguages.includes(name)) setVacationLanguages([...vacationLanguages, name]);
    setLanguageDraft('');
  };
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const start = () => {
    const plan = planSteps({ briefing, courseIds, longRunIds, projectIds, vacationLanguages });
    if (plan.length) void runOvernight(plan, actions);
  };
  const schedule = () => {
    const error = scheduleOvernightPlan({ time, repeat, plan: { briefing, courseIds, longRunIds, projectIds, vacationLanguages } });
    setScheduleError(error ?? '');
    if (!error && alarmsAvailable()) void askForNotifications();
  };
  return (
    <Card title="Overnight plan" subtitle="Keep the app open and the phone on the charger. Steps run one after another until the list is done or you stop." testID="overnight-card">
      <Text style={[styles.text, { color: colors.textSecondary }]} testID="overnight-status">{statusText(status)}</Text>
      {!running && <>
        <Button title={briefing ? "Today's briefing: included" : "Today's briefing: not included"} variant="outline" onPress={() => setBriefing(!briefing)} testID="overnight-briefing" />
        {courses.map((c) => <Button key={c.id} title={`${courseIds.includes(c.id) ? 'Included' : 'Add'}: levels of ${c.title} (${missingAll(c).length})`} variant={courseIds.includes(c.id) ? 'primary' : 'outline'} onPress={() => toggle(courseIds, setCourseIds, c.id)} testID={`overnight-course-${c.id}`} />)}
        {pausedRuns.map((j) => <Button key={j.id} title={`${longRunIds.includes(j.id) ? 'Included' : 'Add'}: Long run, ${j.instruction.slice(0, 40)}`} variant={longRunIds.includes(j.id) ? 'primary' : 'outline'} onPress={() => toggle(longRunIds, setLongRunIds, j.id)} testID={`overnight-longrun-${j.id}`} />)}
        {hasUnfinishedSteps(view) && <Button title="Resume the last plan" variant="outline" onPress={() => { resumeOvernight(actions); }} testID="overnight-resume" />}
        {projects.map((p) => <Button key={p.id} title={`${projectIds.includes(p.id) ? 'Included' : 'Add'}: summarise the documents of ${p.name}`} variant={projectIds.includes(p.id) ? 'primary' : 'outline'} onPress={() => toggle(projectIds, setProjectIds, p.id)} testID={`overnight-summaries-${p.id}`} />)}
        <Text style={[styles.meta, { color: colors.textMuted }]}>Trip words: written once per language by the on-device model, then kept for the games.</Text>
        <TextInput value={languageDraft} onChangeText={setLanguageDraft} placeholder="Language to learn, e.g. Spanish" placeholderTextColor={colors.textMuted} testID="overnight-language-input" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Add language to the plan" variant="outline" onPress={addLanguage} disabled={!languageDraft.trim()} testID="overnight-language-add" />
        {vacationLanguages.map((name) => <Button key={name} title={`Included: trip words for ${name}`} variant="primary" onPress={() => setVacationLanguages(vacationLanguages.filter((x) => x !== name))} testID={`overnight-language-${packKey(name)}`} />)}
        <Button title="Start overnight plan" onPress={start} disabled={nothingPicked} testID="overnight-start" />
        <Text style={[styles.meta, { color: colors.textMuted }]}>Run this plan at a time. It runs while Atlas is open; a notification asks you to open it if it is closed.</Text>
        <TextInput value={time} onChangeText={setTime} placeholder="07:00" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" testID="overnight-schedule-time" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        {REPEATS.map((r) => <Button key={r.id} title={r.label} variant={repeat === r.id ? 'primary' : 'outline'} onPress={() => setRepeat(r.id)} testID={`overnight-schedule-repeat-${r.id}`} />)}
        <Button title="Schedule this plan" variant="outline" onPress={schedule} disabled={nothingPicked} testID="overnight-schedule-save" />
        {!!scheduleError && <Text style={[styles.text, { color: colors.error }]} testID="overnight-schedule-error">{scheduleError}</Text>}
      </>}
      {!!onPlayVacation && Object.values(packs).map((pack) => (
        <View key={pack.language} style={styles.step} testID={`overnight-words-${packKey(pack.language)}`}>
          <Text style={[styles.text, { color: colors.text }]}>{pack.language}: {pack.words.length} word{pack.words.length === 1 ? '' : 's'} saved</Text>
          <Button title={`Match the words to the pictures: ${pack.language}`} variant="outline" onPress={() => onPlayVacation(pack.language, 'match')} testID={`overnight-play-match-${packKey(pack.language)}`} />
          <Button title={`Type the word for each picture: ${pack.language}`} variant="outline" onPress={() => onPlayVacation(pack.language, 'picture')} testID={`overnight-play-type-${packKey(pack.language)}`} />
        </View>
      ))}
      {scheduled.map((t) => (
        <View key={t.id} style={styles.step} testID={`overnight-scheduled-${t.id}`}>
          <Text style={[styles.text, { color: colors.text }]}>Scheduled: {describeTiming(t)}</Text>
          <Button title="Remove scheduled plan" variant="outline" onPress={() => useSchedule.getState().remove(t.id)} testID={`overnight-scheduled-remove-${t.id}`} />
        </View>
      ))}
      {!running && <Button title="Save commute pack" variant="outline" onPress={() => { saveCommutePack(courseIds).catch((e: unknown) => setPackError(e instanceof Error ? e.message : 'The pack could not be saved.')); }} testID="overnight-commute-pack" />}
      {!!packError && <Text style={[styles.text, { color: colors.error }]} testID="overnight-commute-error">{packError}</Text>}
      {!running && steps.length > 0 && <Text style={[styles.text, { color: colors.textSecondary }]} testID="overnight-digest">{digestLine(steps)}</Text>}
      {running && <Button title="Stop after this step" variant="danger" onPress={() => stopOvernight(actions)} testID="overnight-stop" />}
      {steps.map((s) => (
        <View key={s.id} style={styles.step} testID={`overnight-step-${s.id}`}>
          <Text style={[styles.text, { color: colors.text }]}>{s.label}: {STATE_TEXT[s.state]}</Text>
          {!!s.detail && <Text style={[styles.meta, { color: colors.textMuted }]}>{s.detail}</Text>}
        </View>
      ))}
    </Card>
  );
}

/** The morning line: what finished, what failed and what was not reached. */
function digestLine(steps: StepView[]): string {
  const count = (state: StepView['state']) => steps.filter((s) => s.state === state).length;
  return `Last run: ${count('done')} finished, ${count('failed')} failed, ${count('skipped')} not reached.`;
}

function statusText(status: ReturnType<typeof useOvernight.getState>['status']): string {
  switch (status) {
    case 'running': return 'Running. The steps below run one after another.';
    case 'stopping': return 'Stopping. The step in progress finishes or stops, then the run ends.';
    case 'done': return 'Finished. Everything in the plan has been tried.';
    case 'stopped': return 'Stopped. Finished work is kept.';
    default: return 'Not running. Pick the steps, then start.';
  }
}

const styles = StyleSheet.create({
  text: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.metaSmall },
  step: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
});

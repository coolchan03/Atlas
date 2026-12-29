import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { saveCommutePack } from './actions';
import { overnightActions, planSteps } from './actions';
import { hasUnfinishedSteps, resumeOvernight, runOvernight, stopOvernight, useOvernight, type OvernightActions, type StepView } from './overnight';
import { scheduleOvernightPlan, type OvernightRepeat } from './scheduled';
import { PlanBuilder } from './PlanBuilder';
import { LiveProgressPanel, RunSummaryCard } from '../components/LiveProgressPanel';
import { OVERNIGHT_PROGRESS } from './overnight';
import { CompactionProposalCard } from './CompactionProposalCard';
import { useSchedule } from '../schedule/store';
import { describeTiming, parseClock } from '../schedule/due';
import { alarmsAvailable, askForNotifications } from '../schedule/alarms';
import { useVacation, packKey } from '../vacation/store';
import type { RootStackParamList } from '../navigation/types';
import type { PlanItem } from './plan';

export type VacationMode = RootStackParamList['VacationGame']['mode'];

const REPEATS: { id: OvernightRepeat; label: string }[] = [{ id: 'daily', label: 'Every day' }, { id: 'weekdays', label: 'Weekdays' }, { id: 'once', label: 'Once' }];

const STATE_TEXT: Record<StepView['state'], string> = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', skipped: 'Skipped' };

/** Builds the plan in the order the person wants, starts it or schedules it, and stops it. The steps and status come from the overnight engine. */
export function OvernightCard({ actions = overnightActions, onPlayVacation }: { actions?: OvernightActions; onPlayVacation?: (language: string, mode: VacationMode) => void }) {
  const { colors } = useTheme();
  const view = useOvernight();
  const { status, steps, error: runError } = view;
  const [items, setItems] = useState<PlanItem[]>([]);
  const [planError, setPlanError] = useState('');
  const packs = useVacation((s) => s.packs);
  const [packError, setPackError] = useState('');
  const [time, setTime] = useState('07:00');
  const [repeat, setRepeat] = useState<OvernightRepeat>('daily');
  const [scheduleError, setScheduleError] = useState('');
  const scheduled = useSchedule((s) => s.tasks).filter((t) => t.kind === 'overnight');
  const running = status === 'running' || status === 'stopping';
  const courseIds = items.flatMap((i) => (i.kind === 'course' ? [i.courseId] : []));
  // A start time that is not a time of day is refused before anything runs or is saved.
  const badStartTime = items.find((i) => i.kind === 'briefing' && i.notBefore && !parseClock(i.notBefore));
  const start = () => {
    if (badStartTime) { setPlanError('Type the news start time as 05:00.'); return; }
    setPlanError('');
    const plan = planSteps(items);
    if (plan.length) void runOvernight(plan, actions);
  };
  const schedule = () => {
    const error = scheduleOvernightPlan({ time, repeat, items: badStartTime ? [] : items });
    setScheduleError(badStartTime ? 'Type the news start time as 05:00.' : error ?? '');
    if (!error && !badStartTime && alarmsAvailable()) void askForNotifications();
  };
  return (
    <Card title="Overnight plan" subtitle="Keep the app open and the phone on the charger. Steps run in the order below until the list is done or you stop." testID="overnight-card">
      <Text style={[styles.text, { color: colors.textSecondary }]} testID="overnight-status">{statusText(status)}</Text>
      {!!runError && <Text style={[styles.text, { color: colors.error }]} testID="overnight-run-error" accessibilityLiveRegion="polite">{runError}</Text>}
      <PlanBuilder items={items} onChange={setItems} disabled={running} />
      {!!planError && <Text style={[styles.text, { color: colors.error }]} testID="overnight-plan-error">{planError}</Text>}
      <CompactionProposalCard />
      {!running && <>
        <Button title="Start overnight plan" onPress={start} disabled={items.length === 0} testID="overnight-start" />
        {hasUnfinishedSteps(view) && <Button title="Resume the last plan" variant="outline" onPress={() => { resumeOvernight(actions); }} testID="overnight-resume" />}
        <Text style={[styles.meta, { color: colors.textMuted }]}>Run this plan at a time. It runs while Atlantis is open; a notification asks you to open it if it is closed.</Text>
        <TextInput value={time} onChangeText={setTime} placeholder="07:00" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" testID="overnight-schedule-time" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        {REPEATS.map((r) => <Button key={r.id} title={r.label} variant={repeat === r.id ? 'primary' : 'outline'} onPress={() => setRepeat(r.id)} testID={`overnight-schedule-repeat-${r.id}`} />)}
        <Button title="Schedule this plan" variant="outline" onPress={schedule} disabled={items.length === 0} testID="overnight-schedule-save" />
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
      {/* What the running step is doing now, line by line; once the run ends, what worked, what did not and what is left. */}
      {running ? <LiveProgressPanel runKey={OVERNIGHT_PROGRESS} planChatId={null} phaseAlone={false} testID="overnight-live" /> : <RunSummaryCard runKey={OVERNIGHT_PROGRESS} testID="overnight-summary" />}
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
    default: return 'Not running. Add steps in the order you want, then start.';
  }
}

const styles = StyleSheet.create({
  text: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.metaSmall },
  step: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
});

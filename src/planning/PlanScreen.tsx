import React, { useState } from 'react';
import { Alert, Clipboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { useProjectStore } from '../stores';
import type { RootStackParamList } from '../navigation/types';
import { STOP_AFTER, type PhaseStatus } from './plan';
import { deletePlan, editNextStep, planAsText, usePlans } from './planService';

const ICON: Record<PhaseStatus, string> = { pending: 'circle', in_progress: 'play-circle', complete: 'check-circle' };
const WORDS: Record<PhaseStatus, string> = { pending: 'Not started', in_progress: 'In progress', complete: 'Done' };

/** The project's saved plan, as the AI keeps it: phases, next step, decisions, findings, progress and errors. */
export const PlanScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { projectId } = useRoute<RouteProp<RootStackParamList, 'ProjectPlan'>>().params;
  const plan = usePlans((s) => s.plans[projectId]);
  const projectName = useProjectStore((s) => s.projects.find((p) => p.id === projectId)?.name ?? 'Project');
  const [next, setNext] = useState<string | null>(null);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };

  const list = (title: string, items: string[], testID: string) => (items.length ? (
    <Card style={styles.card} testID={testID}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {items.slice().reverse().map((item, i) => <Text key={`${i}-${item.slice(0, 20)}`} style={text}>{item}</Text>)}
    </Card>
  ) : null);

  if (!plan) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
        <ScreenHeader title="Plan" />
        <View style={styles.body} testID="plan-empty">
          <Text style={text}>{projectName} has no plan yet.</Text>
          <Text style={meta}>Open a chat in this project and ask the AI to make a plan, for example "Make a plan for filing my partnership return." It keeps the plan here and picks it up again whenever you come back.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const done = plan.phases.filter((p) => p.status === 'complete').length;
  const confirmDelete = () => Alert.alert('Delete this plan?', 'The phases, notes and progress are removed. Chats in the project are not changed.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { deletePlan(projectId); navigation.goBack(); } },
  ]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Plan" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Card style={styles.card} testID="plan-goal">
          <Text style={[styles.title, { color: colors.text }]}>{plan.goal}</Text>
          <Text style={meta} testID="plan-count">{done} of {plan.phases.length} phases done · {projectName}</Text>
        </Card>

        <Card style={styles.card} testID="plan-phases">
          {plan.phases.map((p, i) => (
            <View key={p.id} style={styles.phase} testID={`plan-phase-${p.id}`}>
              <Icon name={ICON[p.status]} size={18} color={p.status === 'pending' ? colors.textMuted : colors.primary} />
              <View style={styles.phaseText}>
                <Text style={text}>{i + 1}. {p.title}</Text>
                <Text style={meta}>{WORDS[p.status]}{p.result ? `: ${p.result}` : ''}</Text>
              </View>
            </View>
          ))}
        </Card>

        <Card style={styles.card} testID="plan-next">
          <Text style={[styles.title, { color: colors.text }]}>Next step</Text>
          {next === null ? (
            <>
              <Text style={text}>{plan.nextStep}</Text>
              <Button title="Change" variant="outline" onPress={() => setNext(plan.nextStep)} testID="plan-next-edit" />
            </>
          ) : (
            <>
              <TextInput value={next} onChangeText={setNext} multiline maxLength={200} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="plan-next-input" />
              <View style={styles.row}>
                <Button title="Save" onPress={() => { editNextStep(projectId, next); setNext(null); }} disabled={!next.trim()} testID="plan-next-save" />
                <Button title="Cancel" variant="outline" onPress={() => setNext(null)} />
              </View>
            </>
          )}
        </Card>

        {list('Decisions', plan.decisions, 'plan-decisions')}
        {list('Findings', plan.findings, 'plan-findings')}
        {list('Progress', plan.progress.map((x) => `${x.at.slice(0, 10)}: ${x.note}`), 'plan-progress')}
        {plan.errors.length > 0 && (
          <Card style={styles.card} testID="plan-errors">
            <Text style={[styles.title, { color: colors.text }]}>Problems</Text>
            {plan.errors.map((e) => (
              <Text key={e.error} style={text}>{e.error} ({e.attempts} {e.attempts === 1 ? 'time' : 'times'}){e.attempts >= STOP_AFTER ? ' - the AI stopped and is waiting for you' : ''}{e.resolution ? `. ${e.resolution}` : ''}</Text>
            ))}
          </Card>
        )}

        <View style={styles.row}>
          <Button title="Copy as text" variant="outline" onPress={() => Clipboard.setString(planAsText(projectId))} testID="plan-copy" />
          <Button title="Delete plan" variant="outline" onPress={confirmDelete} testID="plan-delete" />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  card: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  phase: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'flex-start' },
  phaseText: { flex: 1 },
  row: { flexDirection: 'row', gap: SPACING.sm },
  input: { borderWidth: 1, padding: SPACING.sm, minHeight: 60 },
});

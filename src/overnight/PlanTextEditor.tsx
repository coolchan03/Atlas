/**
 * The plan as plain text, one step per line, for editing many steps at once. Apply reads the text back; lines that cannot be read
 * are listed under the box and the rest of the plan is still kept.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useTopics } from '../topics/store';
import { useLongRuns } from '../longrun/store';
import { useBookRuns } from '../book/bookRun';
import { useProjectStore } from '../stores/projectStore';
import { useChatStore } from '../stores/chatStore';
import { planToText, parsePlanText } from './planText';
import type { PlanItem } from './plan';

/** The name a step is written with: the course title, the long run's instruction, or the project name. */
const nameOf = (item: PlanItem): string => {
  if (item.kind === 'course') return useTopics.getState().courses.find((c) => c.id === item.courseId)?.title ?? '';
  if (item.kind === 'longrun') return useLongRuns.getState().jobs.find((j) => j.id === item.jobId)?.instruction.slice(0, 60) ?? '';
  if (item.kind === 'book') return useBookRuns.getState().runs.find((b) => b.id === item.runId)?.title ?? '';
  if (item.kind === 'summaries') return useProjectStore.getState().projects.find((p) => p.id === item.projectId)?.name ?? '';
  if (item.kind === 'chat') return useChatStore.getState().conversations.find((c) => c.id === item.conversationId)?.title ?? '';
  if (item.kind === 'social' && item.project) return useProjectStore.getState().projects.find((p) => p.id === item.project)?.name ?? '';
  return '';
};

/** Finds the id a name was written as, ignoring case. Only what exists on the phone can be planned. */
const resolve = (kind: 'course' | 'longrun' | 'summaries' | 'book' | 'chat' | 'project', name: string): string | undefined => {
  const want = name.trim().toLowerCase();
  if (kind === 'course') return useTopics.getState().courses.find((c) => c.title.toLowerCase() === want)?.id;
  if (kind === 'longrun') return useLongRuns.getState().jobs.find((j) => j.instruction.slice(0, 60).toLowerCase() === want)?.id;
  if (kind === 'book') return useBookRuns.getState().runs.find((b) => b.title.toLowerCase() === want)?.id;
  if (kind === 'chat') return useChatStore.getState().conversations.find((c) => !c.isPrivate && c.title.toLowerCase() === want)?.id;
  return useProjectStore.getState().projects.find((p) => p.name.toLowerCase() === want)?.id;
};

export function PlanTextEditor({ items, onChange, disabled }: { items: PlanItem[]; onChange: (items: PlanItem[]) => void; disabled: boolean }) {
  const { colors } = useTheme();
  const [text, setText] = useState(() => planToText(items, nameOf));
  const [problems, setProblems] = useState<string[]>([]);
  const apply = () => {
    const result = parsePlanText(text, resolve);
    setProblems(result.problems);
    if (result.items.length > 0 || result.problems.length === 0) onChange(result.items);
  };
  return (
    <View style={styles.stack}>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        editable={!disabled}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={'briefing at 07:30\ncourse: Spanish basics, 3 levels'}
        placeholderTextColor={colors.textMuted}
        testID="plan-text"
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
      />
      {problems.map((p) => <Text key={p} style={[styles.problem, { color: colors.error }]} testID="plan-text-problem">{p}</Text>)}
      <Button title="Apply the text" variant="outline" disabled={disabled} onPress={apply} testID="plan-text-apply" />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, minHeight: 120, textAlignVertical: 'top', ...TYPOGRAPHY.bodySmall },
  problem: { ...TYPOGRAPHY.metaSmall },
});

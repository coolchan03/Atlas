import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { useLongRuns } from '../longrun/store';
import { pauseLongRun, resumeLongRun } from '../longrun/service';
import type { LongJob } from '../longrun/types';

function RunRow({ job }: { job: LongJob }) {
  const { colors } = useTheme();
  const completed = job.units.filter(u => !!job.results[u.id]).length;
  const status = job.savedDraft ? 'Saved draft' : job.status === 'paused' ? 'Paused' : 'Running';
  return <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`task-longrun-${job.id}`}>
    <Text style={{ color: colors.text }}>{job.privateRun ? 'Private long run' : job.instruction || 'Untitled long run'}</Text>
    <Text style={{ color: colors.textSecondary }}>{`${status}: ${completed} of ${job.units.length} documents`}</Text>
    {!job.privateRun && !!job.activity && <Text style={{ color: colors.textMuted }}>{job.activity}</Text>}
    {job.status === 'running' && <Button title="Pause & save" size="small" variant="outline" onPress={() => pauseLongRun(job.id)} testID={`task-longrun-pause-${job.id}`} />}
    {job.status === 'paused' && <Button title={job.savedDraft ? 'Start' : 'Resume'} size="small" disabled={!job.instruction.trim() || !job.units.length} onPress={() => resumeLongRun(job.id)} testID={`task-longrun-resume-${job.id}`} />}
  </View>;
}
export function LongRunTasks() {
  const jobs = useLongRuns(s => s.jobs);
  const navigation = useNavigation<any>();
  const active = jobs.filter(j => j.status === 'paused' || j.status === 'running');
  if (!active.length) return null;
  return <View style={styles.list}>
    <Button title="Manage saved Long Runs" variant="outline" onPress={() => navigation.navigate('LongRun')} testID="task-longrun-manage" />
    {active.map(job => <RunRow key={job.id} job={job} />)}
  </View>;
}
const styles = StyleSheet.create({
  list: { gap: 8 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
});

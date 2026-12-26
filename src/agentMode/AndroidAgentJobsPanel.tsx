/**
 * Saved jobs on Android: progress, checkpoints, Stop and Resume. A job that Android stopped at an unfinished step
 * needs an explicit review check before Resume. Stop asks a running job to stop after its current document.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import type { LongJob } from '../longrun/types';
import type { AndroidWorkJobRecord } from '../platform/androidWorkJob';
import { ActionGateNotice, useActionGate } from '../components/ActionGate';
import {
  androidAgentForegroundPlan, androidAgentJobFrom, planAndroidAgentResume, resumeAndroidAgentJob, stopAndroidAgentJob,
  type AndroidAgentEnvironment, type AndroidAgentJobView,
} from './androidAgentJob';

interface Props {
  jobs: LongJob[];
  nativeRecord: AndroidWorkJobRecord | null;
  environment: AndroidAgentEnvironment;
  onRefresh: () => Promise<void>;
}

const STATUS_WORD: Record<LongJob['status'], string> = { running: 'Running', paused: 'Paused', done: 'Finished', cancelled: 'Cancelled' };

function statusLabel(view: AndroidAgentJobView): string {
  return view.savedDraft ? 'Saved draft' : STATUS_WORD[view.status];
}

function progressLine(view: AndroidAgentJobView): string {
  const count = `${view.done} of ${view.total} documents done`;
  return view.progressText ? `${count}: ${view.progressText}` : count;
}

function orphanLine(record: AndroidWorkJobRecord): string {
  const state = `Saved Android state: ${record.status.replace('_', ' ')}`;
  return record.progress ? `${state}, ${record.progress}` : state;
}

function checkpointColor(status: 'done' | 'failed', colors: { error: string; text: string }): string {
  return status === 'failed' ? colors.error : colors.text;
}

export const AndroidAgentJobsPanel: React.FC<Props> = ({ jobs, nativeRecord, environment, onRefresh }) => {
  const { colors } = useTheme();
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const rows = useMemo(
    () => jobs.map((job) => ({ job, view: androidAgentJobFrom(job, nativeRecord?.jobId === job.id ? nativeRecord : null) })),
    [jobs, nativeRecord],
  );
  const orphan = nativeRecord && !jobs.some((job) => job.id === nativeRecord.jobId) ? nativeRecord : null;

  const onStop = useCallback((job: LongJob) => {
    const result = stopAndroidAgentJob(job);
    setMessages((prev) => ({ ...prev, [job.id]: result.message }));
    void onRefresh();
  }, [onRefresh]);

  const onResume = useCallback(async (id: string) => {
    setBusyId(id);
    try {
      const result = await resumeAndroidAgentJob(id, { reviewed: !!reviewed[id], environment });
      setMessages((prev) => ({ ...prev, [id]: result.message }));
      await onRefresh();
    } catch (error) {
      setMessages((prev) => ({ ...prev, [id]: error instanceof Error ? error.message : 'The job did not resume.' }));
    } finally {
      setBusyId(null);
    }
  }, [environment, onRefresh, reviewed]);

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="android-agent-jobs">
      <Text style={[styles.cardTitle, { color: colors.text }]}>Running and saved agent jobs</Text>
      {rows.length === 0 && !orphan && (
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="android-agent-jobs-empty">
          No agent jobs are saved yet. Start a long run or use Agent Mode in a chat. Saved jobs show here with progress, Stop and Resume.
        </Text>
      )}
      {rows.map(({ job, view }) => (
        <JobCard
          key={view.id}
          job={job}
          view={view}
          environment={environment}
          record={nativeRecord?.jobId === job.id ? nativeRecord : null}
          checked={!!reviewed[view.id]}
          message={messages[view.id]}
          busy={busyId === view.id}
          onToggleReview={() => setReviewed((prev) => ({ ...prev, [view.id]: !prev[view.id] }))}
          onStop={() => onStop(job)}
          onResume={() => { void onResume(view.id); }}
        />
      ))}
      {orphan && <OrphanRecord record={orphan} />}
    </View>
  );
};

const OrphanRecord: React.FC<{ record: AndroidWorkJobRecord }> = ({ record }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.job, { borderColor: colors.border }]} testID="android-agent-native-record">
      <Text style={[styles.jobTitle, { color: colors.text }]}>{record.title || 'Saved Android job'}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="android-agent-native-record-status">{orphanLine(record)}</Text>
      {!!record.note && <Text style={[styles.meta, { color: colors.textSecondary }]}>{record.note}</Text>}
      <Text style={[styles.body, { color: colors.text }]}>
        This Android notice has no matching job in this install, so nothing will run from it again. Open Long runs to check the saved jobs.
      </Text>
    </View>
  );
};

interface JobCardProps {
  job: LongJob;
  view: AndroidAgentJobView;
  environment: AndroidAgentEnvironment;
  record: AndroidWorkJobRecord | null;
  checked: boolean;
  message?: string;
  busy: boolean;
  onToggleReview: () => void;
  onStop: () => void;
  onResume: () => void;
}

const JobCard: React.FC<JobCardProps> = ({
  job, view, environment, record, checked, message, busy, onToggleReview, onStop, onResume,
}) => {
  const { colors } = useTheme();
  const title = view.savedDraft ? `${view.title} (saved draft)` : view.title;
  const foreground = androidAgentForegroundPlan(view, environment);
  const checkpoints = useMemo(() => view.checkpoints.map((point) => ({
    ...point, color: checkpointColor(point.status, colors),
  })), [view.checkpoints, colors]);
  return (
    <View style={[styles.job, { borderColor: colors.border }]} testID={`android-agent-job-${view.id}`}>
      <View style={styles.jobHead}>
        <Text style={[styles.jobTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`android-agent-job-status-${view.id}`}>{statusLabel(view)}</Text>
      </View>
      <Text style={[styles.body, { color: colors.text }]} testID={`android-agent-job-progress-${view.id}`}>{progressLine(view)}</Text>
      {checkpoints.length > 0 && (
        <View testID={`android-agent-checkpoints-${view.id}`}>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Last saved checkpoints</Text>
          {checkpoints.map((point) => (
            <Text key={point.id} style={[styles.meta, { color: point.color }]}>
              {`${point.status === 'failed' ? 'Failed' : 'Done'}: ${point.label}`}
            </Text>
          ))}
        </View>
      )}
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`android-agent-job-note-${view.id}`}>{view.note}</Text>
      {view.foreground && <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`android-agent-foreground-${view.id}`}>{foreground.detail}</Text>}
      <JobActions
        job={job} view={view} environment={environment} record={record} checked={checked} busy={busy}
        onToggleReview={onToggleReview} onStop={onStop} onResume={onResume}
      />
      {!!message && <Text style={[styles.meta, { color: colors.text }]} testID={`android-agent-message-${view.id}`}>{message}</Text>}
    </View>
  );
};

interface JobActionsProps {
  job: LongJob;
  view: AndroidAgentJobView;
  environment: AndroidAgentEnvironment;
  record: AndroidWorkJobRecord | null;
  checked: boolean;
  busy: boolean;
  onToggleReview: () => void;
  onStop: () => void;
  onResume: () => void;
}

const JobActions: React.FC<JobActionsProps> = ({
  job, view, environment, record, checked, busy, onToggleReview, onStop, onResume,
}) => {
  const { colors } = useTheme();
  const plan = planAndroidAgentResume({ job, record, environment, reviewed: checked });
  const draft = plan.action === 'start-draft';
  const disabled = view.status !== 'paused' || !plan.canResume || busy;
  const startGate = useActionGate({
    screen: 'AndroidAgentMode', action: draft ? 'start-job' : 'resume-job', onPress: onResume, disabled,
  });
  if (view.status === 'running') {
    return (
      <TouchableOpacity
        onPress={onStop}
        accessibilityRole="button"
        accessibilityLabel={`Stop ${view.title} after the current document`}
        style={[styles.action, { borderColor: colors.error }]}
        testID={`android-agent-stop-${view.id}`}
      >
        <Icon name="square" size={16} color={colors.error} />
        <Text style={[styles.actionText, { color: colors.error }]}>Stop</Text>
      </TouchableOpacity>
    );
  }
  if (view.status !== 'paused') return null;
  const buttonWord = busy ? 'Working' : draft ? 'Start saved draft' : 'Resume';
  return (
    <>
      {plan.requiresReview && (
        <TouchableOpacity
          onPress={onToggleReview}
          accessibilityRole="checkbox"
          accessibilityLabel={`I checked the unfinished step for ${view.title}`}
          accessibilityState={{ checked }}
          style={[styles.review, { borderColor: checked ? colors.primary : colors.border }]}
          testID={`android-agent-review-${view.id}`}
        >
          <Icon name={checked ? 'check-square' : 'square'} size={18} color={checked ? colors.primary : colors.textSecondary} />
          <Text style={[styles.reviewText, { color: colors.text }]}>I checked the unfinished step. Resume must not repeat an external action.</Text>
        </TouchableOpacity>
      )}
      <Text style={[styles.meta, { color: plan.canResume ? colors.textSecondary : colors.warning }]} testID={`android-agent-resume-reason-${view.id}`}>
        {plan.reason}
      </Text>
      <TouchableOpacity
        onPress={startGate.onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={draft ? `Start saved draft ${view.title}` : `Resume ${view.title}`}
        accessibilityState={{ disabled, busy }}
        style={[styles.action, { borderColor: colors.primary }, disabled && styles.disabled]}
        testID={`android-agent-resume-${view.id}`}
      >
        <Icon name="play" size={16} color={colors.primary} />
        <Text style={[styles.actionText, { color: colors.primary }]}>{buttonWord}</Text>
      </TouchableOpacity>
      <ActionGateNotice message={startGate.notice} testID={`android-agent-gate-${view.id}`} />
    </>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.md },
  cardTitle: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  job: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  jobHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: SPACING.sm },
  jobTitle: { ...TYPOGRAPHY.body, fontWeight: '400', flex: 1 },
  body: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.meta, fontWeight: '400' },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, minHeight: 48, minWidth: 48, paddingHorizontal: SPACING.md, borderWidth: 1, borderRadius: 8 },
  actionText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  review: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.sm, borderWidth: 1, borderRadius: 8 },
  reviewText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400', flex: 1 },
  disabled: { opacity: 0.4 },
});

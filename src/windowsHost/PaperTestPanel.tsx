/**
 * Windows-only paper-test schedule controls (audit A06). The trusted desktop host owns the config file, the ledger and
 * the Task Scheduler task. This panel never claims a task is registered or a run finished unless the host reports it,
 * and every unavailable or unsupported state is shown in plain words.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING } from '../constants';
import { useTheme } from '../theme';
import { currentTarget } from '../platform/featureSupport';
import { createHypothesisStyles } from '../hypothesis/ui/theme';
import { ActionButton, LabeledInput, Notice } from '../hypothesis/ui/controls';
import {
  paperTestHost, paperTestHostAvailable,
  type PaperTestConfigView, type PaperTestRunResult, type PaperTestSchedule, type PaperTestStatusView,
  type PaperTestTaskView,
} from './paperTestHost';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_TASK_NAME = 'Atlantis Paper Test';

interface PaperDraft {
  taskName: string;
  timezone: string;
  runAtLocal: string;
  enabled: boolean;
  paused: boolean;
}

export interface PaperTestPanelProps {
  /** Plain JSON copy of the frozen model from the current paper-tab experiment, used to fill the form. */
  frozenExperiment?: Record<string, unknown> | null;
}

function localZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

function validZone(value: string): boolean {
  const zone = value.trim();
  if (!zone || zone.length > 80) return false;
  try { return Boolean(new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone); } catch { return false; }
}

function errorText(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? error;
  return String(message || 'The Windows host did not answer.').replace(/\s+/g, ' ').slice(0, 300);
}

function formatUtc(iso?: string | null): string {
  if (!iso) return 'unknown time';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
}

function initialDraft(): PaperDraft {
  return { taskName: DEFAULT_TASK_NAME, timezone: localZone(), runAtLocal: '09:00', enabled: false, paused: false };
}

function draftFrom(config: PaperTestConfigView, status: PaperTestStatusView): PaperDraft {
  const schedule = status.schedule ?? config.schedule;
  return {
    taskName: config.taskName || DEFAULT_TASK_NAME,
    timezone: schedule.timezone,
    runAtLocal: schedule.runAtLocal,
    enabled: schedule.enabled,
    paused: schedule.paused,
  };
}

function scheduleLine(schedule?: PaperTestSchedule): string {
  if (!schedule) return 'Daily schedule: not reported by the host.';
  const mode = !schedule.enabled ? 'off' : schedule.paused ? 'on but paused' : 'on';
  const parts = [`Daily schedule is ${mode} at ${schedule.runAtLocal} (${schedule.timezone}).`];
  const lastAt = schedule.lastRunAt ? ` at ${formatUtc(schedule.lastRunAt)}` : '';
  parts.push(schedule.lastRunDateKey
    ? `Last finished day: ${schedule.lastRunDateKey}${lastAt}.`
    : 'No scheduled run has finished yet.');
  if (schedule.failures) {
    const retry = schedule.nextRetryAt ? `; next retry ${formatUtc(schedule.nextRetryAt)}` : '';
    const plural = schedule.failures === 1 ? '' : 's';
    parts.push(`Failed ${schedule.failures} time${plural}${retry}.`);
  }
  if (schedule.lastError) parts.push(`Last error: ${schedule.lastError}`);
  return parts.join(' ');
}

function taskLine(task?: PaperTestTaskView): string {
  if (!task) return 'Task Scheduler: not reported by the host.';
  if (!task.supported) return 'Task Scheduler registration is not supported on this host.';
  if (!task.registered) return task.lastError ? `No Windows task is registered. Last error: ${task.lastError}` : 'No Windows task is registered yet.';
  let line = `Task "${task.taskName ?? 'unknown'}" is registered`;
  if (task.runAt || task.timezone) line += ` for ${task.runAt ?? '?'} (${task.timezone ?? '?'})`;
  line += task.inSync === false ? ', but it is out of sync with the saved schedule; register again to update it.' : '.';
  if (task.lastRegisteredAt) line += ` Registered at ${formatUtc(task.lastRegisteredAt)}.`;
  if (task.lastError) line += ` Last error: ${task.lastError}`;
  return line;
}

function lastRunText(run: Record<string, unknown> | null): string {
  if (!run) return 'No host run has been recorded yet.';
  const parts: string[] = [];
  for (const key of ['dateKey', 'addedPredictions', 'addedScores', 'action', 'message']) {
    if (run[key] !== undefined) parts.push(`${key}: ${String(run[key])}`);
  }
  return parts.length ? `Last host run: ${parts.join('; ')}.` : `Last host run: ${JSON.stringify(run).slice(0, 240)}.`;
}

function runResultText(result: PaperTestRunResult): string {
  if (result.ran) {
    const reasons = result.reasons?.length ? ` ${result.reasons.slice(0, 3).join(' ')}` : '';
    return `Host paper run done: ${result.addedPredictions} prediction${result.addedPredictions === 1 ? '' : 's'} and ${result.addedScores} score${result.addedScores === 1 ? '' : 's'} added.${reasons}`;
  }
  return `Host paper run skipped: ${result.plan?.reason || result.plan?.action || 'no run was planned'}.`;
}

const HostHeader: React.FC = () => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <View style={extra.header}>
      <Icon name="calendar" size={18} color={colors.primary} />
      <Text style={styles.sectionTitle}>Paper test schedule</Text>
    </View>
  );
};

const HostUnavailable: React.FC<{ windows: boolean }> = ({ windows }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const text = windows
    ? 'The Windows desktop bridge is not connected, so the scheduled paper-test runner is not available in this window. Use the manual paper run below.'
    : 'The daily Task Scheduler runner works only in the Windows app. On Android and the web, this tab shows history and runs manual evaluations; nothing runs in the background. Open the Windows app to save a host config and register the task.';
  return (
    <View style={extra.stack} testID="paper-host-panel">
      <View style={styles.card}>
        <HostHeader />
        <Text style={styles.body} testID="paper-host-unavailable">{text}</Text>
      </View>
    </View>
  );
};

interface StatusCardProps {
  status: PaperTestStatusView | null;
  busy: string | null;
  loading: boolean;
  onRefresh: () => void;
}

const StatusCard: React.FC<StatusCardProps> = ({ status, busy, loading, onRefresh }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <View style={styles.card} testID="paper-host-status">
      <Text style={styles.sectionTitle}>Windows host status</Text>
      {!status && <Text style={styles.small} testID="paper-host-loading">{loading ? 'Checking the Windows host...' : 'Host status has not loaded yet.'}</Text>}
      {!!status && (
        <>
          <Text style={styles.body} testID="paper-host-config-state">
            {status.configured
              ? `Config is saved on this PC for experiment ${status.experimentId ?? 'unknown'}.`
              : 'No config is saved on this PC yet. Fill the JSON below or use the frozen model, then save.'}
          </Text>
          <Text style={styles.small} testID="paper-host-task-status">{taskLine(status.task)}</Text>
          <Text style={styles.small} testID="paper-host-schedule-state">{scheduleLine(status.schedule)}</Text>
          <Text style={styles.small} testID="paper-host-totals">
            {`Ledger totals: ${status.totals.predictions} predictions, ${status.totals.scores} scored, ${status.totals.open} open, ${status.totals.runs} runs. Inputs: ${status.observations} observations, ${status.truths} truths.`}
          </Text>
          <Text style={styles.small} testID="paper-host-last-run">{lastRunText(status.lastRun)}</Text>
          {!status.available && (
            <Notice text="This host reports that the Windows task runner is not available. You can still save config and run a manual host pass." testID="paper-host-unsupported" />
          )}
          {status.warnings.map((warning, index) => (
            <Text key={`${warning}-${index}`} style={styles.small} testID={`paper-host-warning-${index}`}>{warning}</Text>
          ))}
        </>
      )}
      <ActionButton label={busy === 'refresh' ? 'Refreshing' : 'Refresh host status'} onPress={onRefresh} disabled={!!busy} testID="paper-host-refresh" />
    </View>
  );
};

interface ConfigFormProps {
  draft: PaperDraft;
  onDraft: (patch: Partial<PaperDraft>) => void;
  experimentText: string;
  onExperimentText: (value: string) => void;
  frozenJson: string;
  busy: string | null;
  onSave: () => void;
}

const ConfigForm: React.FC<ConfigFormProps> = ({ draft, onDraft, experimentText, onExperimentText, frozenJson, busy, onSave }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  return (
    <View style={styles.card} testID="paper-host-config-form">
      <Text style={styles.sectionTitle}>Windows paper-test config</Text>
      <Text style={styles.small}>
        The trusted host validates the JSON, checks the frozen model fields and stores the files in its own data folder. Register, unregister and run now ask for your approval first. Pause and resume only change the saved local schedule.
      </Text>
      <View style={styles.row}>
        <ActionButton
          label={frozenJson ? 'Use frozen model from this tab' : 'No frozen model on this tab yet'}
          onPress={() => onExperimentText(frozenJson)}
          disabled={!frozenJson || !!busy}
          testID="paper-host-use-frozen"
        />
      </View>
      <LabeledInput
        label="Experiment config JSON"
        hint="Needs id, features, naiveBaseline and a supported frozen model. The host rejects unsafe values."
        value={experimentText}
        onChangeText={onExperimentText}
        multiline
        testID="paper-host-experiment"
      />
      <LabeledInput label="Task Scheduler task name" value={draft.taskName} onChangeText={(taskName) => onDraft({ taskName })} testID="paper-host-task-name" />
      <LabeledInput
        label="Time zone (IANA)"
        hint="For example UTC or America/New_York."
        value={draft.timezone}
        onChangeText={(timezone) => onDraft({ timezone })}
        testID="paper-host-timezone"
      />
      <LabeledInput label="Local run time (HH:MM)" value={draft.runAtLocal} onChangeText={(runAtLocal) => onDraft({ runAtLocal })} testID="paper-host-run-at" />
      <View style={styles.row}>
        <Text style={styles.body}>Enable the daily schedule on this PC</Text>
        <Switch
          value={draft.enabled}
          onValueChange={(enabled) => onDraft({ enabled })}
          trackColor={{ false: colors.border, true: `${colors.primary}80` }}
          thumbColor={draft.enabled ? colors.primary : colors.textMuted}
          accessibilityLabel="Enable the daily paper-test schedule on this PC"
          testID="paper-host-enabled"
        />
      </View>
      <Text style={styles.muted}>
        {`Saved state: ${draft.enabled ? (draft.paused ? 'enabled, paused' : 'enabled') : 'off'}. Save the config, then use the schedule buttons below. Register the Windows task only after the schedule is on and not paused.`}
      </Text>
      <ActionButton label={busy === 'save' ? 'Saving' : 'Save config'} onPress={onSave} primary disabled={!!busy} testID="paper-host-save" />
    </View>
  );
};

interface ControlsProps {
  status: PaperTestStatusView | null;
  config: PaperTestConfigView | null;
  busy: string | null;
  runResult: PaperTestRunResult | null;
  onMode: (mode: 'on' | 'paused' | 'off', message: string) => void;
  onRegister: () => void;
  onUnregister: () => void;
  onRunNow: () => void;
}

interface ControlFlags {
  configured: boolean;
  enabled: boolean;
  paused: boolean;
  supported: boolean;
  registered: boolean;
  inSync: boolean;
}

function baseFlags(status: PaperTestStatusView | null): ControlFlags {
  return {
    configured: status?.configured === true,
    enabled: status?.schedule?.enabled === true,
    paused: status?.schedule?.paused === true,
    supported: status?.task?.supported === true,
    registered: status?.task?.registered === true,
    inSync: status?.task?.inSync !== false,
  };
}

function baseDisabled(flags: ControlFlags): Record<string, boolean> {
  const on = flags.configured && flags.enabled && !flags.paused;
  return {
    enable: !flags.configured || (flags.enabled && !flags.paused),
    pause: !flags.configured || !flags.enabled || flags.paused,
    resume: !flags.configured || !flags.enabled || !flags.paused,
    stop: !flags.configured || !flags.enabled,
    register: !on || !flags.supported || (flags.registered && flags.inSync),
    unregister: !flags.supported || !flags.registered,
    run: !flags.configured,
  };
}

function controlLabels(busy: string | null, flags: ControlFlags): Record<string, string> {
  const register = flags.registered
    ? (flags.inSync ? 'Task registered' : 'Update Task Scheduler task')
    : 'Register Task Scheduler task';
  return {
    enable: busy === 'on' ? 'Enabling' : 'Enable schedule',
    pause: busy === 'paused' ? 'Pausing' : 'Pause schedule',
    resume: busy === 'resume' ? 'Resuming' : 'Resume schedule',
    stop: busy === 'off' ? 'Stopping' : 'Stop schedule',
    register: busy === 'register' ? 'Registering' : register,
    unregister: busy === 'unregister' ? 'Unregistering' : 'Unregister task',
    run: busy === 'run' ? 'Running' : 'Run paper pass now',
  };
}

const ScheduleControls: React.FC<ControlsProps> = (props) => {
  const { status, config, busy, runResult, onMode, onRegister, onUnregister, onRunNow } = props;
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const flags = baseFlags(status);
  const blocked = baseDisabled(flags);
  const labels = controlLabels(busy, flags);
  return (
    <View style={styles.card} testID="paper-host-controls">
      <Text style={styles.sectionTitle}>Schedule and Windows task controls</Text>
      {!flags.configured && (
        <Text style={styles.small} testID="paper-host-save-first">Save a config first to enable the schedule and register the Windows task.</Text>
      )}
      <View style={styles.row}>
        <ActionButton label={labels.enable} onPress={() => onMode('on', 'Daily schedule enabled on this PC.')} disabled={!!busy || blocked.enable} testID="paper-host-enable" />
        <ActionButton label={labels.pause} onPress={() => onMode('paused', 'Daily schedule paused. The saved task stays in place.')} disabled={!!busy || blocked.pause} testID="paper-host-pause" />
        <ActionButton label={labels.resume} onPress={() => onMode('on', 'Daily schedule resumed on this PC.')} disabled={!!busy || blocked.resume} testID="paper-host-resume" />
        <ActionButton label={labels.stop} onPress={() => onMode('off', 'Daily schedule stopped. Unregister the Windows task when you no longer need it.')} disabled={!!busy || blocked.stop} testID="paper-host-stop" />
      </View>
      <View style={styles.row}>
        <ActionButton label={labels.register} onPress={onRegister} primary disabled={!!busy || blocked.register} testID="paper-host-register" />
        <ActionButton label={labels.unregister} onPress={onUnregister} disabled={!!busy || blocked.unregister} testID="paper-host-unregister" />
        <ActionButton label={labels.run} onPress={onRunNow} disabled={!!busy || blocked.run} testID="paper-host-run-now" />
      </View>
      <Text style={styles.muted}>
        Registering asks for one native approval. The task runs node.exe with fixed arguments and no shell. Task Scheduler uses this PC's time zone, so register requires the saved time zone to match it. Run now asks for approval too and works even when the daily schedule is paused.
      </Text>
      {!!runResult && <Text style={styles.small} testID="paper-host-run-result">{runResultText(runResult)}</Text>}
      {!!config && (
        <Text style={styles.muted} testID="paper-host-input-counts">{`Host inputs: ${config.observationCount} observations, ${config.truthCount} truths.`}</Text>
      )}
    </View>
  );
};

/** Windows-only panel for the trusted host's paper-test schedule, task and manual host run. */
export const PaperTestPanel: React.FC<PaperTestPanelProps> = ({ frozenExperiment }) => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const windows = currentTarget() === 'windows';
  const hostReady = windows && paperTestHostAvailable();
  const [status, setStatus] = useState<PaperTestStatusView | null>(null);
  const [config, setConfig] = useState<PaperTestConfigView | null>(null);
  const [draft, setDraft] = useState<PaperDraft>(initialDraft);
  const [experimentText, setExperimentText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [runResult, setRunResult] = useState<PaperTestRunResult | null>(null);
  const frozenJson = useMemo(() => {
    if (!frozenExperiment) return '';
    try { return JSON.stringify(frozenExperiment, null, 2); } catch { return ''; }
  }, [frozenExperiment]);

  useEffect(() => {
    setExperimentText(frozenJson);
  }, [frozenJson]);

  useEffect(() => {
    if (!hostReady) return undefined;
    let alive = true;
    setError('');
    Promise.all([paperTestHost.status(), paperTestHost.getConfig()])
      .then(([nextStatus, nextConfig]) => {
        if (!alive) return;
        setStatus(nextStatus);
        setConfig(nextConfig);
        setDraft(draftFrom(nextConfig, nextStatus));
        if (nextConfig.experiment) setExperimentText(JSON.stringify(nextConfig.experiment, null, 2));
      })
      .catch((err) => { if (alive) setError(errorText(err)); });
    return () => { alive = false; };
  }, [hostReady]);

  const applyResult = (nextStatus: PaperTestStatusView, nextConfig: PaperTestConfigView): void => {
    setStatus(nextStatus);
    setConfig(nextConfig);
    setDraft((previous) => ({ ...previous, ...draftFrom(nextConfig, nextStatus) }));
  };

  const runAct = async (kind: string, work: () => Promise<string | null>): Promise<void> => {
    if (busy) return;
    setBusy(kind);
    setError('');
    setNotice('');
    try {
      const done = await work();
      const [nextStatus, nextConfig] = await Promise.all([paperTestHost.status(), paperTestHost.getConfig()]);
      applyResult(nextStatus, nextConfig);
      if (done) setNotice(done);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const onRefresh = (): void => { void runAct('refresh', async () => 'Host status reloaded.'); };

  const onSave = (): void => {
    void runAct('save', async () => {
      let parsed: unknown;
      try { parsed = JSON.parse(experimentText); } catch { throw new Error('Experiment config must be valid JSON.'); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Experiment config must be a JSON object.');
      const taskName = draft.taskName.trim();
      if (!taskName) throw new Error('Task name is required.');
      if (!TIME_RE.test(draft.runAtLocal.trim())) throw new Error('Run time must use 24-hour HH:MM, for example 09:00.');
      if (!validZone(draft.timezone)) throw new Error('Use a valid time zone name, for example UTC or America/New_York.');
      const saved = await paperTestHost.saveConfig({
        experiment: parsed as Record<string, unknown>,
        taskName,
        schedule: { enabled: draft.enabled, paused: draft.paused, timezone: draft.timezone.trim(), runAtLocal: draft.runAtLocal.trim() },
      });
      if (saved.experiment) setExperimentText(JSON.stringify(saved.experiment, null, 2));
      return 'Config saved on this PC.';
    });
  };

  const onMode = (mode: 'on' | 'paused' | 'off', message: string): void => {
    void runAct(mode === 'on' && status?.schedule.paused ? 'resume' : mode, async () => {
      await paperTestHost.setSchedule({ mode });
      return message;
    });
  };

  const onRegister = (): void => {
    void runAct('register', async () => {
      const result = await paperTestHost.registerTask();
      return `Windows task registered: ${String(result.taskName ?? draft.taskName)}.`;
    });
  };

  const onUnregister = (): void => {
    void runAct('unregister', async () => {
      await paperTestHost.unregisterTask();
      return 'Windows task removed from Task Scheduler.';
    });
  };

  const onRunNow = (): void => {
    void runAct('run', async () => {
      const response = await paperTestHost.runNow();
      setRunResult(response.result);
      return runResultText(response.result);
    });
  };

  if (!hostReady) return <HostUnavailable windows={windows} />;

  return (
    <View style={extra.stack} testID="paper-host-panel">
      <View style={styles.card}>
        <HostHeader />
        <Text style={styles.small}>
          Runs only in the Windows app. The trusted host keeps the config, schedule, inputs and ledger under its own data folder and registers a Task Scheduler job with fixed arguments, never a shell.
        </Text>
      </View>
      <StatusCard status={status} busy={busy} loading={!status && !error} onRefresh={onRefresh} />
      {!!error && <Notice text={error} tone="error" testID="paper-host-error" />}
      {!!notice && <Notice text={notice} tone="success" testID="paper-host-notice" />}
      <ConfigForm
        draft={draft}
        onDraft={(patch) => setDraft((previous) => ({ ...previous, ...patch }))}
        experimentText={experimentText}
        onExperimentText={setExperimentText}
        frozenJson={frozenJson}
        busy={busy}
        onSave={onSave}
      />
      <ScheduleControls
        status={status}
        config={config}
        busy={busy}
        runResult={runResult}
        onMode={onMode}
        onRegister={onRegister}
        onUnregister={onUnregister}
        onRunNow={onRunNow}
      />
    </View>
  );
};

const extra = StyleSheet.create({
  stack: { gap: SPACING.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
});

export default PaperTestPanel;

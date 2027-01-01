import { logIgnored } from '../utils/logIgnored';
import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from './Button';
import { useTheme } from '../theme';
import { useAgentStore } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { useAgentLabRunner } from '../learning/useAgentLabRunner';
import { summarizeGrades, gradeText } from '../learning/gradeSummary';
import { workflowForAgent, availableToolsFor, verifiedArtifact, type WorkflowToolRunner } from '../learning/agentWorkflows';
import type { LabArtifact } from '../learning/agentLab';
import {
  reviewAgentMemories, editAgentMemory, deleteAgentMemory, dedupeAgentMemories, exportMemoriesForSync, type MemoryPatch,
} from '../agents/agentMemory';
import type { ToolCall } from '../services/tools/types';
import { WorkPermitBar } from '../workcenter/ApprovalsPanel';
import { FONT_SIZE, SPACING } from '../constants';

function artifactForTool(tool: string, args: Record<string, unknown>): LabArtifact | undefined {
  if (tool === 'manage_document') return args.action === 'write' ? verifiedArtifact(String(args.name ?? 'document.md'), 'file', 'Saved by manage_document') : undefined;
  if (tool === 'update_project_document') return verifiedArtifact('Project document', 'file', 'Updated the shared project document');
  if (tool === 'coding_task') return verifiedArtifact('Code changes.diff', 'diff', 'Changed files returned by coding_task');
  if (tool === 'run_checks') return verifiedArtifact('Test results.log', 'test-log', 'Test output returned by run_checks');
  if (tool === 'queue_for_approval') return verifiedArtifact(String(args.title ?? 'Queued draft.md'), 'report', 'Draft queued for approval');
  return undefined;
}

/** Runs each workflow step through the main validated tool pipeline (the gate still asks before a risky call). */
const workflowRunner: WorkflowToolRunner = async ({ tool, args }) => {
  try {
    const { runGatedTool } = require('../services/tools/toolGate') as typeof import('../services/tools/toolGate');
    const { executeToolCall } = require('../services/tools/handlers') as typeof import('../services/tools/handlers');
    const call: ToolCall = { id: `lab-${Date.now()}-${tool}`, name: tool, arguments: args };
    const result = await runGatedTool(call, undefined, () => executeToolCall(call));
    if (result.status === 'error' || result.error) return { ok: false, output: result.error ?? result.content ?? 'The tool failed.' };
    const artifact = artifactForTool(tool, args);
    return { ok: true, output: result.content ?? '', ...(artifact ? { artifact } : {}) };
  } catch (error) {
    return { ok: false, output: error instanceof Error ? error.message : String(error) };
  }
};

function toolsForLab(agentId: string, projectId?: string | null): string[] {
  try { return availableToolsFor(agentId, projectId); } catch { return []; }
}

function WorkflowSection({ agentId, busy, projectId, runs, onRun }: {
  agentId: string; busy: boolean; projectId?: string | null; runs: import('../learning/agentLab').LabRun[];
  onRun: (workflow: NonNullable<ReturnType<typeof workflowForAgent>>, runner: WorkflowToolRunner, tools: string[]) => void;
}) {
  const { colors } = useTheme();
  const workflow = useMemo(() => workflowForAgent(agentId), [agentId]);
  const availableTools = useMemo(() => (workflow ? toolsForLab(agentId, projectId) : []), [agentId, projectId, workflow]);
  const workflowRuns = runs.filter((run) => !!run.workflowId);
  if (!workflow) return null;
  const missing = workflow.requiredTools.filter((tool) => !availableTools.includes(tool));
  return (
    <View style={styles.panel} testID="lab-workflow">
      <Text style={[styles.title, { color: colors.text }]}>Sample workflow: {workflow.title}</Text>
      <Text style={{ color: colors.textSecondary }}>Goal: {workflow.goal}</Text>
      <Text style={{ color: colors.textSecondary }}>Steps: {workflow.steps.map((step) => step.title).join(' → ')}</Text>
      <Text style={{ color: colors.textSecondary }}>Required tools: {workflow.requiredTools.join(', ')}</Text>
      {workflow.prerequisites.map((line) => <Text key={line} style={{ color: colors.textSecondary }}>{line}</Text>)}
      {missing.length > 0 && (
        <Text style={{ color: colors.error }} testID="lab-workflow-blocked">
          Blocked here: this agent does not have {missing.join(', ')} in this setup. {workflow.prerequisites.join(' ')}
        </Text>
      )}
      <Button title={busy ? 'Running…' : 'Run sample workflow'} variant="outline" disabled={busy || missing.length > 0}
        onPress={() => onRun(workflow, workflowRunner, availableTools)} testID="lab-run-workflow" />
      <Text style={{ color: colors.textSecondary }}>The workflow runs its steps through the real tool gate, records every tool in the trace, checks each result, and needs a verified output artifact. A blocked or failed run is shown as blocked or failed, never as done.</Text>
      {workflowRuns.length > 0 && (
        <View style={styles.subPanel} testID="lab-workflow-runs">
          <Text style={[styles.title, { color: colors.text }]}>Workflow runs</Text>
          {workflowRuns.map((run) => (
            <View key={run.id} style={styles.runBox} testID={`lab-workflow-run-${run.id}`}>
              <Text style={{ color: colors.text }}>{new Date(run.at).toLocaleString()} | {run.status ?? 'unknown'}{run.verified ? ' | verified artifact' : ' | no verified artifact'}{run.regression ? ` | change ${Math.round(run.regression.delta ?? 0)}` : ''}</Text>
              <Text style={{ color: colors.textSecondary }}>{run.answer}</Text>
              {!!run.permissions?.length && <Text style={{ color: colors.textSecondary }}>Tools used: {run.permissions.join(', ')}</Text>}
              {!!run.trace?.length && run.trace.slice(0, 8).map((entry, index) => (
                <Text key={`${run.id}-trace-${index}`} style={{ color: colors.textSecondary }}>Trace: {entry.tool} · {entry.ok ? 'ok' : 'failed'}{entry.result ? ` · ${entry.result.slice(0, 80)}` : ''}</Text>
              ))}
              {(run.artifacts ?? []).map((artifact, index) => (
                <Text key={`${run.id}-art-${index}`} style={{ color: colors.textSecondary }}>Artifact: {artifact.name} ({artifact.kind}, {artifact.verified ? 'verified' : 'not verified'})</Text>
              ))}
              {(run.checks ?? []).filter((check) => !check.ok).map((check) => (
                <Text key={`${run.id}-check-${check.id}`} style={{ color: colors.error }}>Failed check: {check.reason}</Text>
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function MemoryReviewSection({ agent, onPatch }: { agent: import('../stores/agentStore').Agent; onPatch: (patch: MemoryPatch | null) => void }) {
  const { colors } = useTheme();
  const memories = reviewAgentMemories(agent);
  const syncable = exportMemoriesForSync(agent).records.length;
  return (
    <View style={styles.panel} testID="lab-memories">
      <Text style={[styles.title, { color: colors.text }]}>Agent memory review</Text>
      <Text style={{ color: colors.textSecondary }}>Every fact shows where it came from, how long it is kept and whether it is approved. Facts shared with other agents or devices must be approved and are never shared from a protected chat.</Text>
      {memories.length === 0 && <Text style={{ color: colors.textSecondary }} testID="lab-memories-empty">No memories are saved for this agent.</Text>}
      {memories.map((memory, index) => (
        <View key={memory.id} style={styles.runBox} testID={`lab-memory-${index}`}>
          <Text style={{ color: colors.text }}>{memory.text}</Text>
          <Text style={{ color: colors.textSecondary }}>
            {memory.provenanceLabel} · {memory.retentionLabel}
            {memory.expired ? ' · expired' : ''}{memory.approved ? ' · approved' : ' · waiting for approval'}
            {memory.sync ? ' · sync' : ''}{memory.protected ? ' · never shared' : ''}
          </Text>
          <View style={styles.rowButtons}>
            <Button title={memory.approved ? 'Unapprove' : 'Approve'} variant="outline" size="small"
              onPress={() => onPatch(editAgentMemory(agent, memory.id, { approved: !memory.approved }))} testID={`lab-memory-approve-${index}`} />
            <Button title="Delete" variant="outline" size="small"
              onPress={() => onPatch(deleteAgentMemory(agent, memory.id))} testID={`lab-memory-delete-${index}`} />
          </View>
        </View>
      ))}
      <View style={styles.rowButtons}>
        <Button title="Remove duplicates" variant="outline" size="small" onPress={() => onPatch(dedupeAgentMemories(agent))} testID="lab-memory-dedupe" />
        <Button title="Check sync copy" variant="outline" size="small" testID="lab-memory-sync" onPress={() => {
          Alert.alert('Encrypted sync copy', `${syncable} approved item${syncable === 1 ? '' : 's'} can be synced through an encrypted channel. Protected or unapproved items stay on this device.`);
        }} />
      </View>
    </View>
  );
}

export function AgentLabPanel({ agentId }: { agentId: string }) {
  const { colors } = useTheme();
  const agent = useAgentStore(s => s.agents.find(a => a.id === agentId));
  const [question, setQuestion] = useState(agent?.labCase?.question ?? '');
  const [expected, setExpected] = useState(agent?.labCase?.expected ?? '');
  const { busy, run, runWorkflow } = useAgentLabRunner(agentId);
  const current = useAppStore(s => s.activeModelId);
  const test = { question: question.trim(), expected: expected.trim() };
  if (!agent) return null;
  const applyMemoryPatch = (patch: MemoryPatch | null) => { if (patch) useAgentStore.getState().updateAgent(agentId, patch); };
  return <View style={styles.panel} testID="agent-testing-lab">
    <Text style={[styles.title, { color: colors.text }]}>Agent testing lab</Text>
    <WorkPermitBar />
    <Text style={{ color: colors.textSecondary }}>Local baseline: test the saved agent instructions using the local study engine (which may use the configured background model). No project retrieval or automatic memories. The grade checks expected facts, not all possible errors.</Text>
    <Text style={{ color: colors.textSecondary }}>Question to repeat</Text>
    <TextInput multiline value={question} maxLength={2000} onChangeText={setQuestion} placeholder="Repeatable question" placeholderTextColor={colors.textMuted} accessibilityLabel="Repeatable question for this test" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="lab-question" />
    <Text style={{ color: colors.textSecondary }}>Expected facts, one per line</Text>
    <TextInput multiline value={expected} maxLength={2000} onChangeText={setExpected} placeholder="Expected facts, one per line" placeholderTextColor={colors.textMuted} accessibilityLabel="Expected facts, one per line" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="lab-facts" />
    <Button title={busy ? 'Testing…' : 'Save and run local test'} disabled={busy || !current || !test.question || !test.expected} onPress={() => run(test).catch(logIgnored('run(test)'))} testID="lab-run" />
    {!!agent.labRuns?.length && <View style={styles.panel} testID="lab-grades">
      <Text style={[styles.title, { color: colors.text }]}>Graded checks by model</Text>
      {summarizeGrades(agent.labRuns, agent.name).map(row => <Text key={row.model} testID={`lab-grade-${row.model}`} accessibilityLabel={`${row.model}: ${gradeText(row)}`} style={{ color: colors.textSecondary }}>
        {row.model} | {row.role} | {gradeText(row)}
      </Text>)}
    </View>}
    {(agent.labRuns ?? []).filter((r) => !r.workflowId).map(r => <View key={r.id} style={styles.panel}>
      <Text style={{ color: colors.text }}>{new Date(r.at).toLocaleString()} | {r.model} | {r.score === null ? 'Not graded' : `${Math.round(r.score * 100)}%`} | {(r.durationMs / 1000).toFixed(1)}s</Text>
      <Text style={{ color: colors.textSecondary }}>{r.test.question}</Text>
      <Text style={{ color: colors.textSecondary }}>Expected: {r.test.expected}</Text>
      <Text style={{ color: colors.textSecondary }}>Settings: {r.settings}</Text>
      <Text style={{ color: colors.textSecondary }}>Saved prompt: {r.prompt.slice(0, 300)}{r.prompt.length > 300 ? '…' : ''}</Text>
      <Text style={{ color: colors.text }}>{r.error ?? r.answer}</Text>
      {!!r.missing.length && <Text style={{ color: colors.error }}>Missing: {r.missing.join('; ')}</Text>}
    </View>)}
    {!!agent.labRuns?.length && <Button title="Clear test history" variant="outline" disabled={busy} onPress={() => Alert.alert('Clear test history?', 'The saved test question will remain.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => useAgentStore.getState().updateAgent(agentId, { labRuns: [] }) },
    ])} />}
    <WorkflowSection agentId={agentId} busy={busy} projectId={agent.projectId} runs={agent.labRuns ?? []}
      onRun={(workflow, runner, tools) => { runWorkflow(workflow, runner, tools).catch(logIgnored('runWorkflow')); }} />
    <MemoryReviewSection agent={agent} onPatch={applyMemoryPatch} />
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8, paddingVertical: 8 },
  subPanel: { gap: 6, paddingTop: SPACING.sm },
  runBox: { gap: 3, paddingVertical: SPACING.xs },
  rowButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  input: { borderWidth: 1, borderRadius: 8, padding: 8, minHeight: 48 },
});

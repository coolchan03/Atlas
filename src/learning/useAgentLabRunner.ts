import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useAgentStore } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { generateId } from '../utils/generateId';
import { askShaped } from '../study/engine';
import { validateLabCase, gradeLabAnswer, type LabCase, type LabRun } from './agentLab';
import { runAgentWorkflow, availableToolsFor, type AgentWorkflow, type WorkflowToolRunner } from './agentWorkflows';
import { appendWorkflowRun, workflowLabRun } from './workflowRecord';

function currentModelInfo(): { model: string; settings: string } {
  const s = useAppStore.getState();
  return {
    model: s.downloadedModels.find((m) => m.id === s.loadedTextModelId)?.name ?? 'Unknown resident model',
    settings: JSON.stringify({ backend: s.settings.inferenceBackend, contextLength: s.settings.contextLength, temperature: s.settings.temperature }),
  };
}

export function useAgentLabRunner(agentId: string) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = async (test: LabCase) => {
    if (running.current) return;
    try { validateLabCase(test); } catch (e) { Alert.alert('Test', (e as Error).message); return; }
    const agent = useAgentStore.getState().agents.find(a => a.id === agentId);
    if (!agent) return;
    const prompt = `${agent.systemPrompt}${agent.lessons ? '\n\nLessons:\n'.concat(String(agent.lessons)) : ''}`;
    if (prompt.length > 24_000) { Alert.alert('Test', 'Saved instructions are too long for a baseline test.'); return; }
    running.current = true; setBusy(true);
    const record: LabRun = { id: generateId(), at: Date.now(), test, prompt, model: 'Unknown resident model', settings: 'Unavailable', durationMs: 0, answer: '', score: null, missing: [] };
    try {
      record.answer = await askShaped(prompt, test.question, { label: 'Agent baseline test', maxTokens: 512, progress: event => {
        if (event !== 'reading') return;
        const s = useAppStore.getState();
        record.model = s.downloadedModels.find(m => m.id === s.loadedTextModelId)?.name ?? 'Unknown resident model';
        record.settings = JSON.stringify({ backend: s.settings.inferenceBackend, contextLength: s.settings.contextLength, temperature: s.settings.temperature, maxOutput: 512 });
      } });
      if (!record.answer.trim()) throw new Error('The model returned no answer.');
      Object.assign(record, gradeLabAnswer(record.answer, test));
      record.answer = record.answer.slice(0, 6000);
    } catch (e) {
      record.error = String((e as Error)?.message ?? e).slice(0, 500);
      record.score = null;
    } finally {
      record.durationMs = Date.now() - record.at;
      const latest = useAgentStore.getState().agents.find(a => a.id === agentId);
      if (latest) useAgentStore.getState().updateAgent(agentId, { labCase: test, labRuns: [record, ...(latest.labRuns ?? [])].slice(0, 5) });
      running.current = false; setBusy(false);
    }
  };

  /** Run a real task workflow with a tool runner, save its trace, artifacts and checks, and keep regression history (audit AG13). */
  const runWorkflow = async (workflow: AgentWorkflow, runner: WorkflowToolRunner, availableTools?: string[]) => {
    if (running.current) return null;
    const agent = useAgentStore.getState().agents.find(a => a.id === agentId);
    if (!agent) return null;
    running.current = true; setBusy(true);
    const at = Date.now();
    try {
      const info = currentModelInfo();
      const result = await runAgentWorkflow(workflow, {
        runner,
        availableTools: availableTools ?? availableToolsFor(agentId, agent.projectId),
      });
      const record = workflowLabRun({ id: generateId(), at, workflow, result, model: info.model, settings: info.settings, prompt: agent.systemPrompt });
      const latest = useAgentStore.getState().agents.find(a => a.id === agentId);
      if (latest) useAgentStore.getState().updateAgent(agentId, { labRuns: appendWorkflowRun(latest.labRuns, record) });
      return record;
    } catch (e) {
      Alert.alert('Test', String((e as Error)?.message ?? e));
      return null;
    } finally {
      running.current = false; setBusy(false);
    }
  };

  return { busy, run, runWorkflow };
}

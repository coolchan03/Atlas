/** Saved Hypothesis Lab workspace: protocol revisions, imported dataset, evaluation runs, reports and paper ledger. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { blankDraft, templateFor } from './templates';
import { parseDataset } from './dataset';
import { defaultEvalConfig, exploratoryDraft, lockProtocol, protocolChanged, protocolComplete } from './protocol';
import { evaluateHypothesis, prepareSeries, reproduceEvaluation, type ReproduceResult } from './evaluate';
import {
  appendPredictions, appendScores, DEFAULT_PAPER_SCHEDULE, freezeExperiment, setPaperScheduleMode,
  type LedgerEvent, type PaperExperiment, type PaperScheduleState, type RunLogRecord,
} from './paperLedger';
import { parsePaperCsv } from './paperCsv';
import { isDateKey } from './paperDates';
import type { DataSourceMeta, EvalConfig, EvaluationResult, ParsedDataset, Protocol, ProtocolDraft } from './types';

export interface SavedRun {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  protocolId: string;
  protocolVersion: number;
  protocolTitle: string;
  protocol: Protocol;
  config: EvalConfig;
  datasetHash: string;
  source: DataSourceMeta;
  result: EvaluationResult;
  reportDraft: string;
}

export interface SourceDraft { source: string; license: string; asOf: string; revision: string }

export interface HypothesisData {
  draft: ProtocolDraft;
  protocol: Protocol | null;
  editingProtocol: boolean;
  dataset: ParsedDataset | null;
  sourceDraft: SourceDraft;
  config: EvalConfig | null;
  runs: SavedRun[];
  activeRunId: string | null;
  paperExperiments: PaperExperiment[];
  ledger: LedgerEvent[];
  schedule: PaperScheduleState;
}

export interface HypothesisActions {
  setDraft: (patch: Partial<ProtocolDraft>) => void;
  applyTemplate: (templateId: string) => void;
  lockProtocol: (now?: string) => { ok: boolean; error?: string };
  editProtocol: () => void;
  setSource: (patch: Partial<SourceDraft>) => void;
  importDataset: (input: { text: string; fileName?: string; source?: Partial<SourceDraft> }) => { ok: boolean; error?: string };
  setConfig: (next: EvalConfig) => void;
  runEvaluation: (now?: string) => { ok: boolean; error?: string; runId?: string };
  /** Writes and locks a protocol from the loaded data, then runs it. With a question, the protocol asks that question. */
  runExploratory: (question?: string, now?: string) => { ok: boolean; error?: string; runId?: string };
  /** Tests other data and saves the run, leaving the loaded data and the protocol draft as they are. */
  runAside: (input: { text: string; source: Partial<SourceDraft> }, question: string, now?: string) => { ok: boolean; error?: string; runId?: string };
  setActiveRun: (runId: string | null) => void;
  updateReport: (runId: string, text: string) => void;
  renameRun: (runId: string, name: string) => void;
  deleteRun: (runId: string) => void;
  reproduceRun: (runId: string) => ReproduceResult;
  startPaperExperiment: (runId: string, now?: string) => { ok: boolean; error?: string; experimentId?: string };
  setSchedule: (patch: Partial<PaperScheduleState>) => void;
  setScheduleMode: (mode: 'on' | 'paused' | 'off') => void;
  runManualPaper: (input: { experimentId: string; observationsText?: string; truthText?: string; runDateKey: string; now?: string }) => { ok: boolean; message: string; reasons: string[] };
}

export type HypothesisState = HypothesisData & HypothesisActions;

export const MAX_SAVED_RUNS = 12;
export const HYPOTHESIS_STORAGE_KEY = 'atlas-hypothesis-lab-v1';

function savedRun(inputs: { protocol: Protocol; config: EvalConfig; dataset: ParsedDataset }, result: EvaluationResult, at: string): SavedRun {
  const { protocol, config, dataset } = inputs;
  return {
    id: newId('run'), name: protocol.title, createdAt: at, updatedAt: at,
    protocolId: protocol.id, protocolVersion: protocol.version, protocolTitle: protocol.title,
    protocol: { ...protocol }, config: { ...config, features: [...config.features] }, datasetHash: dataset.hash,
    source: { ...dataset.source }, result, reportDraft: result.report,
  };
}

const emptySource = (): SourceDraft => ({ source: '', license: '', asOf: '', revision: '' });

export function initialHypothesisData(): HypothesisData {
  return {
    draft: blankDraft(), protocol: null, editingProtocol: false, dataset: null, sourceDraft: emptySource(), config: null,
    runs: [], activeRunId: null, paperExperiments: [], ledger: [], schedule: { ...DEFAULT_PAPER_SCHEDULE },
  };
}

const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function sourceMeta(draft: SourceDraft, fileName?: string): Partial<DataSourceMeta> {
  return {
    ...(draft.source || fileName ? { source: draft.source || fileName } : {}),
    license: draft.license, asOf: draft.asOf, revision: draft.revision,
  };
}

function logRecord(input: { experimentId?: string; dateKey: string; at: string; ok: boolean; message: string }): RunLogRecord {
  const record: RunLogRecord = { type: 'run', id: newId('runlog'), dateKey: input.dateKey, at: input.at, ok: input.ok, message: input.message };
  if (input.experimentId) record.experimentId = input.experimentId;
  return record;
}

export const useHypothesisStore = create<HypothesisState>()(
  persist((set, get) => ({
    ...initialHypothesisData(),

    setDraft: (patch) => set((state) => ({ draft: { ...state.draft, ...patch } })),

    applyTemplate: (templateId) => {
      if (templateId === 'blank') { set({ draft: blankDraft(), editingProtocol: true }); return; }
      const template = templateFor(templateId);
      if (!template) return;
      set({ draft: { ...template.draft }, editingProtocol: true });
    },

    lockProtocol: (now) => {
      const state = get();
      if (state.protocol && !protocolChanged(state.draft, state.protocol)) {
        set({ editingProtocol: false });
        return { ok: true };
      }
      if (!protocolComplete(state.draft)) return { ok: false, error: 'Complete every protocol field before you lock and test.' };
      const result = lockProtocol({ draft: state.draft, previous: state.protocol, now });
      if (!result.ok) return result;
      set({ protocol: result.protocol, draft: { ...result.protocol }, editingProtocol: false });
      return { ok: true };
    },

    editProtocol: () => {
      const state = get();
      set({ draft: state.protocol ? { ...state.protocol } : state.draft, editingProtocol: true });
    },

    setSource: (patch) => set((state) => {
      const sourceDraft = { ...state.sourceDraft, ...patch };
      const dataset = state.dataset ? { ...state.dataset, source: { ...state.dataset.source, ...sourceMeta(sourceDraft) } } : null;
      return { sourceDraft, dataset };
    }),

    importDataset: (input) => {
      const state = get();
      const draft = { ...state.sourceDraft, ...(input.source ?? {}) };
      const parsed = parseDataset({ text: input.text, fileName: input.fileName, source: sourceMeta(draft, input.fileName) });
      if (!parsed.ok) return { ok: false, error: parsed.error };
      set({ dataset: parsed.dataset, sourceDraft: { ...draft, source: draft.source || input.fileName || '' }, config: null });
      return { ok: true };
    },

    setConfig: (next) => set({ config: next }),

    runEvaluation: (now) => {
      const state = get();
      if (!state.dataset) return { ok: false, error: 'Import a CSV file or paste CSV data first.' };
      if (!state.protocol) return { ok: false, error: 'Lock the research protocol before you evaluate.' };
      if (protocolChanged(state.draft, state.protocol)) return { ok: false, error: 'The protocol text changed. Lock the new revision before you evaluate.' };
      const config: EvalConfig = { ...(state.config ?? defaultEvalConfig(state.dataset, state.protocol.baseline)), baseline: state.protocol.baseline };
      const result = evaluateHypothesis({ dataset: state.dataset, protocol: state.protocol, config, now });
      if (!result.ok) return { ok: false, error: result.error };
      const run = savedRun({ protocol: state.protocol, config, dataset: state.dataset }, result, now ?? new Date().toISOString());
      const runs = [run, ...state.runs].slice(0, MAX_SAVED_RUNS);
      set({ runs, activeRunId: run.id, config });
      return { ok: true, runId: run.id };
    },

    runExploratory: (question, now) => {
      const state = get();
      if (!state.dataset) return { ok: false, error: 'Load some data first.' };
      const draft = exploratoryDraft(state.dataset, question);
      const locked = lockProtocol({ draft, previous: state.protocol, now });
      if (!locked.ok) return locked;
      set({ protocol: locked.protocol, draft: { ...locked.protocol }, editingProtocol: false, config: null });
      return get().runEvaluation(now);
    },

    runAside: (input, question, now) => {
      const parsed = parseDataset({ text: input.text, source: sourceMeta({ ...emptySource(), ...input.source }) });
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const locked = lockProtocol({ draft: exploratoryDraft(parsed.dataset, question), now });
      if (!locked.ok) return locked;
      const config = defaultEvalConfig(parsed.dataset, locked.protocol.baseline);
      const result = evaluateHypothesis({ dataset: parsed.dataset, protocol: locked.protocol, config, now });
      if (!result.ok) return { ok: false, error: result.error };
      const run = savedRun({ protocol: locked.protocol, config, dataset: parsed.dataset }, result, now ?? new Date().toISOString());
      set((state) => ({ runs: [run, ...state.runs].slice(0, MAX_SAVED_RUNS), activeRunId: run.id }));
      return { ok: true, runId: run.id };
    },

    setActiveRun: (runId) => set({ activeRunId: runId }),

    updateReport: (runId, text) => set((state) => ({
      runs: state.runs.map((run) => (run.id === runId ? { ...run, reportDraft: text, updatedAt: new Date().toISOString() } : run)),
    })),

    renameRun: (runId, name) => set((state) => ({
      runs: state.runs.map((run) => (run.id === runId ? { ...run, name: name.trim() || run.name, updatedAt: new Date().toISOString() } : run)),
    })),

    deleteRun: (runId) => {
      set((state) => ({
        runs: state.runs.filter((run) => run.id !== runId), activeRunId: state.activeRunId === runId ? null : state.activeRunId,
      }));
    },

    reproduceRun: (runId) => {
      const state = get();
      const run = state.runs.find((item) => item.id === runId);
      if (!run) return { reproducible: false, differences: ['That saved run no longer exists.'] };
      if (!run.result.manifest) return { reproducible: false, differences: ['The saved run has no manifest to reproduce.'] };
      if (!state.dataset) return { reproducible: false, differences: ['Import the same CSV again; the saved run does not keep a copy of your raw data.'] };
      if (state.dataset.hash !== run.datasetHash) return { reproducible: false, differences: [`The imported data is not the same file (saved hash ${run.datasetHash.slice(0, 12)}..., current ${state.dataset.hash.slice(0, 12)}...).`] };
      return reproduceEvaluation({ dataset: state.dataset, protocol: run.protocol, config: run.config, stored: run.result });
    },

    startPaperExperiment: (runId, now) => {
      const state = get();
      const run = state.runs.find((item) => item.id === runId);
      if (!run || !state.dataset) return { ok: false, error: 'Run an evaluation first, then start a paper test from the saved run.' };
      if (state.dataset.hash !== run.datasetHash) return { ok: false, error: 'Import the same data file as the saved run before you freeze a paper-test model.' };
      const series = prepareSeries({ dataset: state.dataset, config: run.config, baseline: run.config.baseline });
      if (!series.ok) return { ok: false, error: series.error ?? 'The data could not be prepared.' };
      const trainEnd = Math.floor(series.rows.length * run.config.trainFraction);
      try {
        const experiment = freezeExperiment({
          series, config: run.config, trainEnd, id: newId('paper'), protocolId: run.protocolId,
          protocolVersion: run.protocolVersion, title: run.protocolTitle, kind: run.protocol.kind, now,
        });
        set({ paperExperiments: [experiment, ...state.paperExperiments] });
        return { ok: true, experimentId: experiment.id };
      } catch (error: any) {
        return { ok: false, error: String(error?.message ?? error) };
      }
    },

    setSchedule: (patch) => set((state) => ({ schedule: { ...state.schedule, ...patch } })),
    setScheduleMode: (mode) => set((state) => ({ schedule: setPaperScheduleMode(state.schedule, mode) })),

    runManualPaper: (input) => {
      const state = get();
      const experiment = state.paperExperiments.find((item) => item.id === input.experimentId);
      if (!experiment) return { ok: false, message: 'Choose a frozen paper-test experiment first.', reasons: [] };
      if (!isDateKey(input.runDateKey)) return { ok: false, message: 'Run day must look like YYYY-MM-DD.', reasons: [] };
      if (!(input.observationsText ?? '').trim() && !(input.truthText ?? '').trim()) {
        return { ok: false, message: 'Add observations or ground truth CSV first.', reasons: [] };
      }
      const now = input.now ?? new Date().toISOString();
      const reasons: string[] = [];
      let ledger = state.ledger;
      let addedPredictions = 0;
      let addedScores = 0;
      if (input.observationsText && input.observationsText.trim()) {
        const observations = parsePaperCsv({ text: input.observationsText, experiment, kind: 'observations', now });
        if (!observations.ok) return { ok: false, message: observations.error ?? 'The observations CSV could not be read.', reasons: [] };
        const appended = appendPredictions({ experiment, ledger, observations: observations.rows as any, runDateKey: input.runDateKey, now, sourceLabel: observations.source ?? 'Manual paper entry' });
        ledger = [...ledger, ...appended.events];
        addedPredictions = appended.added;
        reasons.push(...appended.reasons, ...observations.reasons);
      }
      if (input.truthText && input.truthText.trim()) {
        const truths = parsePaperCsv({ text: input.truthText, experiment, kind: 'truths', now });
        if (!truths.ok) return { ok: false, message: truths.error ?? 'The ground-truth CSV could not be read.', reasons: [] };
        const appended = appendScores({ ledger, truths: truths.rows as any, runDateKey: input.runDateKey, now, experimentId: experiment.id });
        ledger = [...ledger, ...appended.events];
        addedScores = appended.added;
        reasons.push(...appended.reasons, ...truths.reasons);
      }
      const message = `Paper ledger: added ${addedPredictions} prediction${addedPredictions === 1 ? '' : 's'} and ${addedScores} score${addedScores === 1 ? '' : 's'}.`;
      ledger = [...ledger, logRecord({ experimentId: experiment.id, dateKey: input.runDateKey, at: now, ok: true, message })];
      set({ ledger });
      return { ok: true, message, reasons };
    },
  }), {
    name: HYPOTHESIS_STORAGE_KEY,
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

/**
 * On-device state for the job assistant (audit handoff Part 2): saved searches, confirmed sources, verified
 * openings, experience library, employer briefs, application drafts, submission records, standing authorizations
 * and interview preparation. No network or UI code lives here.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EmployerBrief, SavedSearchFilters, SavedSearchRun } from './searchTypes';
import type { JobSource } from './sources';
import { defaultSourceCatalog } from './sources';
import type { ExperienceEntry, ExperienceQuestionState } from './experiences';
import type { ApplicationFieldKind, ApplicationFormField } from './applicationPlan';
import { answerKey, type AnswerBankEntry } from './applicationAnswers';
import type { ApplicationPacket } from './applicationPacket';
import type { StandingAuthorization, SubmissionRecord } from './submissionTypes';
import type { VerifyLeadsResult } from './leads';
import type { ApplicationDraft, BehavioralDraft } from './applicationDraft';
import { projectSubmissionToJob } from './submissionSync';

export type { ApplicationDraft, BehavioralDraft };

export interface SearchResultRecord {
  run: SavedSearchRun;
  verified: VerifyLeadsResult;
  ranked: VerifyLeadsResult['openings'];
  failed: Array<{ opening: VerifyLeadsResult['openings'][number]; failures: string[] }>;
  savedAt: number;
}

const MAX_SEARCHES = 20;
const MAX_RUNS = 12;
const MAX_SUBMISSIONS = 200;
const MAX_BRIEF_HISTORY = 10;
const MAX_ANSWER_BANK = 500;

/** Merges a new run/result for a search, keeping the store small. */
function capRecord<T>(record: Record<string, T>, keep: number): Record<string, T> {
  const entries = Object.entries(record);
  if (entries.length <= keep) return record;
  return Object.fromEntries(entries.slice(-keep));
}

export interface JobAssistantState {
  searches: SavedSearchFilters[];
  catalog: JobSource[];
  runs: Record<string, SavedSearchRun>;
  results: Record<string, SearchResultRecord>;
  experiences: ExperienceEntry[];
  answerBank: AnswerBankEntry[];
  packets: Record<string, ApplicationPacket>;
  experienceState: ExperienceQuestionState;
  useOnceExperience?: ExperienceEntry;
  briefs: Record<string, EmployerBrief>;
  briefHistory: Record<string, EmployerBrief[]>;
  applications: Record<string, ApplicationDraft>;
  submissions: SubmissionRecord[];
  authorizations: Record<string, StandingAuthorization>;
  saveSearch: (filters: SavedSearchFilters) => void;
  removeSearch: (id: string) => void;
  setCatalog: (catalog: JobSource[]) => void;
  toggleSource: (id: string) => void;
  setRun: (run: SavedSearchRun) => void;
  setResult: (searchId: string, result: SearchResultRecord) => void;
  recordExperience: (questionId: string, action: 'skip' | 'correct' | 'use_once' | 'save', outcome: {
    entries: ExperienceEntry[]; entry?: ExperienceEntry; persisted: boolean; skipped?: boolean;
  }) => void;
  addExperience: (entry: ExperienceEntry) => void;
  clearUseOnce: () => void;
  setBrief: (jobId: string, brief: EmployerBrief) => void;
  setApplication: (jobId: string, patch: Partial<ApplicationDraft>) => void;
  /** Saves or updates a reusable answer, keyed by its normalized question. */
  saveAnswer: (input: {
    key?: string; question: string; label?: string; answer: string; refinedAnswer?: string;
    fieldId?: string; kind?: ApplicationFieldKind | 'page'; jobId?: string; jobTitle?: string; url?: string; now?: number;
  }) => void;
  /** Replaces the refined form of a saved answer without changing the original. */
  refineSavedAnswer: (key: string, refinedAnswer: string, now?: number) => void;
  removeAnswer: (key: string) => void;
  setPacket: (jobId: string, packet: ApplicationPacket) => void;
  removePacket: (jobId: string) => void;
  addSubmission: (record: SubmissionRecord) => void;
  setAuthorization: (jobId: string, authorization: StandingAuthorization | undefined) => void;
  reset: () => void;
}

export const emptyAssistantState = () => ({
  searches: [] as SavedSearchFilters[],
  catalog: defaultSourceCatalog(),
  runs: {} as Record<string, SavedSearchRun>,
  results: {} as Record<string, SearchResultRecord>,
  experiences: [] as ExperienceEntry[],
  answerBank: [] as AnswerBankEntry[],
  packets: {} as Record<string, ApplicationPacket>,
  experienceState: {} as ExperienceQuestionState,
  useOnceExperience: undefined as ExperienceEntry | undefined,
  briefs: {} as Record<string, EmployerBrief>,
  briefHistory: {} as Record<string, EmployerBrief[]>,
  applications: {} as Record<string, ApplicationDraft>,
  submissions: [] as SubmissionRecord[],
  authorizations: {} as Record<string, StandingAuthorization>,
});

export const useJobAssistant = create<JobAssistantState>()(persist((set) => ({
  ...emptyAssistantState(),
  saveSearch: (filters) => set((state) => ({
    searches: [filters, ...state.searches.filter((item) => item.id !== filters.id)].slice(0, MAX_SEARCHES),
  })),
  removeSearch: (id) => set((state) => ({
    searches: state.searches.filter((item) => item.id !== id),
    runs: Object.fromEntries(Object.entries(state.runs).filter(([key]) => key !== id)),
    results: Object.fromEntries(Object.entries(state.results).filter(([key]) => key !== id)),
  })),
  setCatalog: (catalog) => set({ catalog }),
  toggleSource: (id) => set((state) => ({
    catalog: state.catalog.map((source) => (source.id === id ? { ...source, confirmed: !source.confirmed } : source)),
  })),
  setRun: (run) => set((state) => ({ runs: capRecord({ ...state.runs, [run.filtersId]: run }, MAX_RUNS) })),
  setResult: (searchId, result) => set((state) => ({
    results: capRecord({ ...state.results, [searchId]: result }, MAX_RUNS),
  })),
  recordExperience: (questionId, action, outcome) => set((state) => {
    const stateBefore = state.experienceState;
    const nextState: ExperienceQuestionState = { ...stateBefore };
    if (action === 'skip') {
      nextState.skipped = Array.from(new Set([...(stateBefore.skipped ?? []), questionId]));
    } else if (outcome.persisted) {
      nextState.answered = Array.from(new Set([...(stateBefore.answered ?? []), questionId]));
    }
    return {
      experiences: outcome.persisted ? outcome.entries : state.experiences,
      ...(action === 'use_once' && outcome.entry ? { useOnceExperience: outcome.entry } : {}),
      experienceState: nextState,
    };
  }),
  addExperience: (entry) => set((state) => ({
    experiences: [...state.experiences.filter((item) => item.id !== entry.id), entry],
    useOnceExperience: state.useOnceExperience?.id === entry.id ? undefined : state.useOnceExperience,
  })),
  clearUseOnce: () => set({ useOnceExperience: undefined }),
  setBrief: (jobId, brief) => set((state) => ({
    briefs: { ...state.briefs, [jobId]: brief },
    briefHistory: capRecord({ ...state.briefHistory, [jobId]: [...(state.briefHistory[jobId] ?? []), brief].slice(-MAX_BRIEF_HISTORY) }, 60),
  })),
  setApplication: (jobId, patch) => set((state) => ({
    applications: { ...state.applications, [jobId]: { ...(state.applications[jobId] ?? {}), ...patch } },
  })),
  saveAnswer: (input) => set((state) => {
    const question = input.question.replace(/\s+/g, ' ').trim();
    if (!question || !input.answer.trim()) return state;
    const key = input.key || answerKey(question);
    const existing = state.answerBank.find((entry) => entry.key === key);
    const now = input.now ?? Date.now();
    const entry: AnswerBankEntry = {
      key,
      question,
      label: (input.label || question).replace(/\s+/g, ' ').trim(),
      answer: input.answer.trim().slice(0, 20000),
      ...(input.refinedAnswer?.trim() ? { refinedAnswer: input.refinedAnswer.trim().slice(0, 20000) } : {}),
      ...(input.fieldId ? { fieldId: input.fieldId } : existing?.fieldId ? { fieldId: existing.fieldId } : {}),
      ...(input.kind ? { kind: input.kind } : existing?.kind ? { kind: existing.kind } : {}),
      ...(input.jobId ? { jobId: input.jobId } : existing?.jobId ? { jobId: existing.jobId } : {}),
      ...(input.jobTitle ? { jobTitle: input.jobTitle } : existing?.jobTitle ? { jobTitle: existing.jobTitle } : {}),
      ...(input.url ? { url: input.url } : existing?.url ? { url: existing.url } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      useCount: existing?.useCount ?? 0,
      ...(existing?.lastUsedAt !== undefined ? { lastUsedAt: existing.lastUsedAt } : {}),
    };
    return {
      answerBank: [...state.answerBank.filter((item) => item.key !== key), entry].slice(-MAX_ANSWER_BANK),
    };
  }),
  refineSavedAnswer: (key, refinedAnswer, now = Date.now()) => set((state) => ({
    answerBank: state.answerBank.map((entry) => (entry.key === key
      ? { ...entry, ...(refinedAnswer.trim() ? { refinedAnswer: refinedAnswer.trim().slice(0, 20000) } : { refinedAnswer: undefined }), updatedAt: now }
      : entry)),
  })),
  removeAnswer: (key) => set((state) => ({ answerBank: state.answerBank.filter((entry) => entry.key !== key) })),
  setPacket: (jobId, packet) => set((state) => ({ packets: { ...state.packets, [jobId]: packet } })),
  removePacket: (jobId) => set((state) => {
    const packets = { ...state.packets };
    delete packets[jobId];
    return { packets };
  }),
  addSubmission: (record) => {
    set((state) => {
      const exists = state.submissions.some((item) => item.id === record.id);
      const submissions = exists
        ? state.submissions.map((item) => (item.id === record.id ? record : item))
        : [...state.submissions, record].slice(-MAX_SUBMISSIONS);
      return {
        submissions,
        applications: { ...state.applications, [record.jobId]: { ...(state.applications[record.jobId] ?? {}), lastSubmissionId: record.id } },
      };
    });
    // A confirmed submission is the source of truth; project it onto the saved job flow.
    projectSubmissionToJob(record);
  },
  setAuthorization: (jobId, authorization) => set((state) => {
    const next = { ...state.authorizations };
    if (authorization) next[jobId] = authorization; else delete next[jobId];
    return { authorizations: next };
  }),
  reset: () => set(emptyAssistantState()),
}), {
  name: 'atlas-job-assistant',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (state) => ({
    searches: state.searches,
    catalog: state.catalog,
    runs: state.runs,
    results: state.results,
    experiences: state.experiences,
    answerBank: state.answerBank,
    packets: state.packets,
    experienceState: state.experienceState,
    useOnceExperience: state.useOnceExperience,
    briefs: state.briefs,
    briefHistory: state.briefHistory,
    applications: state.applications,
    submissions: state.submissions,
    authorizations: state.authorizations,
  }),
}));

/** Latest submission record for one job, if any. */
export function latestSubmissionFor(submissions: SubmissionRecord[], jobId: string): SubmissionRecord | undefined {
  for (let i = submissions.length - 1; i >= 0; i -= 1) {
    if (submissions[i].jobId === jobId) return submissions[i];
  }
  return undefined;
}

/** Form field labels the application planner knows how to ask about. */
export type { ApplicationFormField };

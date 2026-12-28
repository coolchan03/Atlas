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
import type { ApplicationFormField } from './applicationPlan';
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

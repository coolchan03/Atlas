import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerProjectCleaner } from '../stores/storeRefs';
import {
  emptyPipeline, finishStage, normalizePipeline, startStage,
  type BookEditorialArtifacts, type BookPipeline, type BookStage, type StageMove,
} from './bookPipeline';

interface State {
  /** Stage status per project id. */
  pipelines: Record<string, BookPipeline>;
  /** Editorial evidence per project id (critic report, revised manuscript, independent review, validated PDF). */
  artifacts: Record<string, BookEditorialArtifacts>;
  start: (projectId: string, stage: BookStage, artifacts?: BookEditorialArtifacts) => StageMove;
  finish: (projectId: string, stage: BookStage, artifacts?: BookEditorialArtifacts) => StageMove;
  recordArtifacts: (projectId: string, patch: Partial<BookEditorialArtifacts>) => void;
}

export const useBookPipeline = create<State>()(persist((set, get) => {
  const apply = (projectId: string, nextArtifacts: BookEditorialArtifacts | undefined, move: (pipeline: BookPipeline, artifacts: BookEditorialArtifacts) => StageMove): StageMove => {
    const current = normalizePipeline(get().pipelines[projectId] ?? emptyPipeline());
    const currentArtifacts = get().artifacts?.[projectId] ?? {};
    const merged = { ...currentArtifacts, ...(nextArtifacts ?? {}) };
    const result = move(current, merged);
    if (result.ok) {
      set({
        pipelines: { ...get().pipelines, [projectId]: result.pipeline },
        artifacts: { ...(get().artifacts ?? {}), [projectId]: merged },
      });
    }
    return result;
  };
  return {
    pipelines: {},
    artifacts: {},
    start: (projectId, stage, artifacts) => apply(projectId, artifacts, (p, a) => startStage(p, stage, a)),
    finish: (projectId, stage, artifacts) => apply(projectId, artifacts, (p, a) => finishStage(p, stage, a)),
    recordArtifacts: (projectId, patch) => set((state) => {
      const current = state.artifacts?.[projectId] ?? {};
      return { artifacts: { ...(state.artifacts ?? {}), [projectId]: { ...current, ...patch } } };
    }),
  };
}, {
  name: 'atlas-book-pipeline',
  storage: createJSONStorage(() => AsyncStorage),
  // Older saved pipelines end at timeline. Fill in the newer editorial stages as todo on load.
  merge: (saved, current) => {
    const stored = (saved ?? {}) as Partial<State>;
    const pipelines: Record<string, BookPipeline> = {};
    for (const [projectId, pipeline] of Object.entries(stored.pipelines ?? {})) pipelines[projectId] = normalizePipeline(pipeline);
    return { ...current, pipelines, artifacts: stored.artifacts ?? {} };
  },
}));

registerProjectCleaner('book-pipeline', (projectId) => {
  useBookPipeline.setState((state: any) => {
    const pipelines = { ...state.pipelines };
    delete pipelines[projectId];
    const artifacts = { ...(state.artifacts ?? {}) };
    delete artifacts[projectId];
    return { pipelines, artifacts };
  });
});

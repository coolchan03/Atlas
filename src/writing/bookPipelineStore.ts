import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyPipeline, startStage, finishStage, type BookPipeline, type BookStage, type StageMove } from './bookPipeline';

interface State {
  /** Stage status per project id. */
  pipelines: Record<string, BookPipeline>;
  start: (projectId: string, stage: BookStage) => StageMove;
  finish: (projectId: string, stage: BookStage) => StageMove;
}

export const useBookPipeline = create<State>()(persist((set, get) => {
  const apply = (projectId: string, move: (p: BookPipeline) => StageMove): StageMove => {
    const current = get().pipelines[projectId] ?? emptyPipeline();
    const result = move(current);
    if (result.ok) set({ pipelines: { ...get().pipelines, [projectId]: result.pipeline } });
    return result;
  };
  return {
    pipelines: {},
    start: (projectId, stage) => apply(projectId, (p) => startStage(p, stage)),
    finish: (projectId, stage) => apply(projectId, (p) => finishStage(p, stage)),
  };
}, { name: 'atlas-book-pipeline', storage: createJSONStorage(() => AsyncStorage) }));

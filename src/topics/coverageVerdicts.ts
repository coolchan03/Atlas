import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ragService } from '../services/rag';
import type { Verdict } from './examMatch';
import { judgeTopic, type JudgeAsk } from './coverageJudge';

/**
 * The model's verdict per exam topic, saved on the phone. A verdict is kept for one set of documents: adding or removing a document makes
 * the topics judged again. Only the verdict is saved, never the passages.
 */
interface VerdictState { verdicts: Record<string, Verdict>; put: (key: string, verdict: Verdict) => void }

export const useCoverageVerdicts = create<VerdictState>()(persist((set) => ({
  verdicts: {},
  put: (key, verdict) => set((s) => ({ verdicts: { ...s.verdicts, [key]: verdict } })),
}), {
  name: 'atlas-coverage-verdicts',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ verdicts: s.verdicts }),
}));

const documentsKey = (ids: Array<number | string>): string => [...ids].map(String).sort().join(',');

/**
 * Judges each topic against the project's documents: the passages closest in meaning to the topic are read by the model, which says
 * whether they teach it. A topic with no passage at all is missing, without asking the model. Topics already judged for these documents
 * are not judged again.
 */
export async function judgeExam(
  projectId: string,
  topics: string[],
  options: { onProgress?: (done: number, total: number) => void; ask?: JudgeAsk } = {},
): Promise<Record<string, Verdict>> {
  const { onProgress = () => undefined, ask } = options;
  if (!topics.length) return {};
  const docs = await ragService.getDocumentsInScope(projectId);
  const docsKey = documentsKey(docs.map((d: { id: number }) => d.id));
  const out: Record<string, Verdict> = {};
  for (const [i, topic] of topics.entries()) {
    const key = `${projectId}|${docsKey}|${topic}`;
    const saved = useCoverageVerdicts.getState().verdicts[key];
    if (saved) out[topic] = saved;
    else {
      const found = await ragService.searchProject(projectId, topic, { topK: 4 });
      const passages = (found?.chunks ?? []).map((c: { content: unknown }) => String(c.content));
      const verdict = passages.length ? await judgeTopic(topic, passages, ask) : 'missing';
      if (verdict) { out[topic] = verdict; useCoverageVerdicts.getState().put(key, verdict); }
    }
    onProgress(i + 1, topics.length);
  }
  return out;
}

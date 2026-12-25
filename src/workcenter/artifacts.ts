/**
 * Artifact and output center (audit H12). Finished work names its output separately from the transcript:
 * documents, exports, diffs, test logs and research reports with a preview and a version. Outputs are derived
 * from finished durable work and can also be saved here with versions. Pure helpers plus a small persisted store.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import type { WorkItem } from './types';
import { workSourceLabel } from './aggregate';

export type ArtifactKind = 'document' | 'export' | 'diff' | 'test-log' | 'research' | 'other';

export const ARTIFACT_KIND_LABEL: Record<ArtifactKind, string> = {
  document: 'Document',
  export: 'Export',
  diff: 'Code change',
  'test-log': 'Test log',
  research: 'Research report',
  other: 'Output',
};

export interface OutputArtifact {
  id: string;
  title: string;
  kind: ArtifactKind;
  version: number;
  createdAt: number;
  updatedAt: number;
  /** Where the output came from, in plain words. */
  source: string;
  taskId?: string;
  preview: string;
  content?: string;
}

export interface NewArtifact {
  title: string;
  kind?: ArtifactKind;
  source: string;
  taskId?: string;
  preview?: string;
  content?: string;
}

const KIND_RULES: Array<{ kind: ArtifactKind; test: RegExp }> = [
  { kind: 'diff', test: /\.(diff|patch)$|\bdiff\b|\bpatch\b|\bchanged files?\b/i },
  { kind: 'test-log', test: /\.(log)$|\btests?\b|\btest log\b|\btest results?\b/i },
  { kind: 'research', test: /\bresearch\b|\bsources?\b|\bcitations?\b|\bbrief\b/i },
  { kind: 'export', test: /\.(csv|xlsx|json|zip|pptx)$|\bexport\b|\bbackup\b/i },
  { kind: 'document', test: /\.(md|docx|pdf|txt|rtf|odt)$|\bdocument\b|\bdraft\b|\bletter\b|\binvoice\b|\bstatement\b|\breport\b/i },
];

/** Guess the artifact kind from its title or output. Pure. */
export function artifactKindFor(title: string, hint?: string): ArtifactKind {
  const text = `${title} ${hint ?? ''}`;
  return KIND_RULES.find((rule) => rule.test.test(text))?.kind ?? 'other';
}

export function artifactTitleKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Add an output to the list; a later output with the same title gets the next version. Pure. */
export function addArtifactToList(list: OutputArtifact[], input: NewArtifact, now: number = Date.now()): { list: OutputArtifact[]; artifact: OutputArtifact } {
  const title = input.title.trim() || 'Untitled output';
  const key = artifactTitleKey(title);
  const previous = list.filter((item) => artifactTitleKey(item.title) === key);
  const version = previous.reduce((max, item) => Math.max(max, item.version), 0) + 1;
  const artifact: OutputArtifact = {
    id: `art-${generateId()}`,
    title,
    kind: input.kind ?? artifactKindFor(title, input.preview),
    version,
    createdAt: now,
    updatedAt: now,
    source: input.source,
    taskId: input.taskId,
    preview: (input.preview ?? input.content ?? 'No preview was saved.').replace(/\s+/g, ' ').trim().slice(0, 240),
    ...(input.content ? { content: input.content.slice(0, 20_000) } : {}),
  };
  return { list: [artifact, ...list].slice(0, 200), artifact };
}

/** Outputs named by finished or running work items, so a task ends with an accessible named output. Pure. */
export function artifactsFromWorkItems(items: WorkItem[]): OutputArtifact[] {
  return items.flatMap((item) => {
    if (!item.artifact) return [];
    const kind = artifactKindFor(item.artifact, `${item.title} ${item.completion.status}`);
    return [{
      id: `work-${item.id}`,
      title: item.artifact,
      kind,
      version: 1,
      createdAt: item.updatedAt,
      updatedAt: item.updatedAt,
      source: `${workSourceLabel(item.source)}: ${item.title}`,
      taskId: item.id,
      preview: item.completion.summary,
    }];
  });
}

/** Group outputs by title so each row can show its latest version and the versions before it. Pure. */
export function groupArtifactsByTitle(artifacts: OutputArtifact[]): Array<{ key: string; title: string; latest: OutputArtifact; versions: OutputArtifact[] }> {
  const groups = new Map<string, OutputArtifact[]>();
  for (const artifact of artifacts) {
    const key = artifactTitleKey(artifact.title);
    groups.set(key, [...(groups.get(key) ?? []), artifact]);
  }
  return [...groups.entries()].map(([key, versions]) => {
    const sorted = [...versions].sort((a, b) => b.version - a.version || b.updatedAt - a.updatedAt);
    return { key, title: sorted[0].title, latest: sorted[0], versions: sorted };
  }).sort((a, b) => b.latest.updatedAt - a.latest.updatedAt);
}

interface ArtifactState {
  artifacts: OutputArtifact[];
  add: (input: NewArtifact) => OutputArtifact;
  remove: (id: string) => void;
  clear: () => void;
}

export const useArtifacts = create<ArtifactState>()(persist((set, get) => ({
  artifacts: [],
  add: (input) => {
    const added = addArtifactToList(get().artifacts, input);
    set({ artifacts: added.list });
    return added.artifact;
  },
  remove: (id) => set((state) => ({ artifacts: state.artifacts.filter((artifact) => artifact.id !== id) })),
  clear: () => set({ artifacts: [] }),
}), { name: 'atlas-output-artifacts', storage: createJSONStorage(() => AsyncStorage) }));

import type { GenerationMeta } from '../types';
import type { CheckedCitation } from './citations';

/** What produced a reply, in the parts the "Why this answer" sheet shows. Empty parts are left out by the sheet. */
export interface WhyAnswer {
  model?: string;
  /** Learned lessons (memories) the reply was written with. */
  memories: string[];
  /** The sources the reply cites: the search results it was given, or the document excerpts. */
  sources: CheckedCitation[];
  /** Tools the model was allowed to use for this turn. */
  tools: string[];
  /** Settings that shape the answer, as plain "name: value" lines. */
  settings: string[];
  cutOff: boolean;
}

/** Pure: builds the sheet's parts from what was recorded with the reply. `sources` is the same list the chips under the reply show. */
export function whyAnswer(meta: Partial<GenerationMeta> | undefined, sources: CheckedCitation[]): WhyAnswer {
  const settings: string[] = [];
  const layers = meta?.gpuLayers ? `, ${meta.gpuLayers} layers on the GPU` : '';
  if (meta?.gpuBackend) settings.push(`Backend: ${meta.gpuBackend}${layers}`);
  else if (meta) settings.push(`Backend: ${meta.gpu ? 'GPU' : 'CPU'}`);
  if (meta?.cacheType) settings.push(`Memory cache: ${meta.cacheType}`);
  return {
    model: meta?.modelName,
    memories: meta?.lessonsUsed ?? [],
    sources,
    tools: meta?.routedToolNames ?? [],
    settings,
    cutOff: !!meta?.truncated,
  };
}

/** True when the reply has anything to show; false when nothing was recorded for it. */
export function hasWhyAnswer(a: WhyAnswer): boolean {
  return !!(a.model || a.memories.length || a.sources.length || a.tools.length || a.settings.length || a.cutOff);
}

/**
 * The document excerpts the latest reply was written from, numbered as the model saw them ([1], [2]...), kept for the source
 * list under the reply. Set when the excerpts are put in the prompt and read when the reply is finished.
 */
import { promptPassage, type PromptChunk } from './promptPassages';
import { stripInjection } from '../../learning/sourceSafety';

export interface TurnSource { title: string; quote: string; /** The project document it came from, so the source can be opened. */ file?: { path: string; name: string; size: number };
  /** A passage of a research library, so the original can be opened from the citation (see researchLibrary/openSource). */
  library?: { libraryId: string; documentId: string; locator?: string; checksum?: string };
  /** Instruction-like sentences removed from this excerpt before the model read it. Shown in the source list. */
  ignored?: number }

// Keep full evidence transient; only citation previews are serialized.
const evidence = new WeakMap<TurnSource, string>();
export const passageForSource = (source: TurnSource): string => evidence.get(source) ?? source.quote;
let current: TurnSource[] = [];
export const setTurnSources = (sources: TurnSource[]): void => { current = sources; };
export const turnSources = (): TurnSource[] => current;

/** The excerpts of a search result as numbered sources (the number is the position + 1, as in the prompt). */
export function sourcesFromChunks(chunks: PromptChunk[], docs: Array<{ name: string; path: string; size?: number }> = []): TurnSource[] {
  return chunks.map((c) => {
    const doc = docs.find((d) => d.name === c.name);
    const passage = promptPassage(chunks, c);
    const ignored = stripInjection(passage).removed;
    const source: TurnSource = { title: `${c.name} (part ${c.position + 1})`, quote: c.content.replace(/\s+/g, ' ').trim().slice(0, 200), ...(doc?.path ? { file: { path: doc.path, name: doc.name, size: doc.size ?? 0 } } : {}), ...(ignored ? { ignored } : {}) };
    evidence.set(source, passage);
    return source;
  });
}

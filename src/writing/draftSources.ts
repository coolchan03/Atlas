/** The passages a draft is checked against: what the project's documents (or the offline library) say about each claim in it. */
import { claimsOf, passagesFor } from '../services/sourceCheck';
import type { SourcePassage } from './claimCheck';

/** Every distinct passage the draft's claims are checked against, each named by its source. */
export async function sourcesForDraft(draft: string, projectId: string | undefined): Promise<SourcePassage[]> {
  const seen = new Map<string, SourcePassage>();
  for (const claim of claimsOf(draft)) {
    for (const passage of await passagesFor(claim, projectId).catch(() => [])) {
      if (!seen.has(passage.text)) seen.set(passage.text, { name: passage.source, text: passage.text });
    }
  }
  return [...seen.values()];
}

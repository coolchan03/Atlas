/**
 * The list behind "Compact long chats": which chats are long enough to compact, and whether the compaction rules allow each one.
 * A chat the rules refuse is still listed, with the reason, and starts unselected. Pure: the facts are passed in.
 */
import { compactionDecision, type CompactionFacts, type CompactionRefusal, THERAPY_AGENT_ID } from './compactionRules';

/** A chat is long by size, not message count: at least this many characters are not yet folded into its summary (about 5,000 tokens). */
export const LONG_CHAT_CHARS = 20000;
/** The newest messages kept word for word; the rest become the summary. */
export const KEEP_LAST_MESSAGES = 6;

/** pending is the message count shown to the person; chars is what the size rule reads. */
export interface LongChat { id: string; title: string; pending: number; chars: number }
export interface CompactCandidate extends LongChat { refusal: CompactionRefusal | null; therapy: boolean }

export function planCompactAll(chats: LongChat[], facts: (id: string) => CompactionFacts, threshold = LONG_CHAT_CHARS): CompactCandidate[] {
  return chats
    .filter(c => c.chars >= threshold)
    .map(c => {
      const f = facts(c.id);
      const refusal = compactionDecision(f, false).refusal ?? null;
      const therapy = (f.chatAgentId || f.projectAgentId) === THERAPY_AGENT_ID;
      return { ...c, refusal, therapy };
    })
    .sort((a, b) => b.chars - a.chars);
}

export interface CompactAllResult { compacted: number; refused: number; failed: number }

/** Compacts the selected chats one at a time. A therapy chat is compacted only when it was selected with its explicit yes. */
export async function compactSelected(
  ids: string[],
  compact: (id: string, keepLast: number, explicitYes: boolean) => Promise<boolean>,
  explicitYesIds: Set<string>,
): Promise<CompactAllResult> {
  const result: CompactAllResult = { compacted: 0, refused: 0, failed: 0 };
  for (const id of ids) {
    try {
      const done = await compact(id, KEEP_LAST_MESSAGES, explicitYesIds.has(id));
      if (done) result.compacted += 1; else result.refused += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

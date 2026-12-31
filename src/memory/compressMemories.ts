/**
 * Rewrites saved facts into a shorter list with the loaded model, so prompts stay small. It works a few facts at a time and
 * keeps the originals of any group where the reply lost a number or did not come out shorter. Nothing is saved here.
 */
const BATCH_CHARS = 1500;

const PROMPT = 'Rewrite these remembered facts as the shortest list that keeps every name, number, date and preference. Merge facts that say the same thing. Add nothing. Reply with one fact per line and no other words.';

const numbers = (text: string): string[] => text.match(/\d+(?:[.,:/-]\d+)*/g) ?? [];
const size = (facts: string[]): number => facts.reduce((sum, fact) => sum + fact.length, 0);

function batches(facts: string[]): string[][] {
  const out: string[][] = [];
  for (const fact of facts) {
    const last = out[out.length - 1];
    if (last && size(last) + fact.length <= BATCH_CHARS) last.push(fact);
    else out.push([fact]);
  }
  return out;
}

const factsIn = (reply: string): string[] => reply.replace(/<think>[\s\S]*?<\/think>/g, '').split('\n')
  .map((line) => line.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, '').trim().slice(0, 600))
  .filter((line) => line && !/^(here|sure|facts?)\b.*:$/i.test(line));

export async function compressFacts(facts: string[], ask: (prompt: string) => Promise<string>, onProgress?: (done: number, total: number) => void): Promise<string[]> {
  const groups = batches(facts);
  const out: string[] = [];
  for (const [i, group] of groups.entries()) {
    onProgress?.(i + 1, groups.length);
    const shorter = factsIn(await ask(`${PROMPT}\n\n${group.join('\n')}`));
    const kept = new Set(numbers(shorter.join('\n')));
    const safe = shorter.length > 0 && size(shorter) < size(group) && numbers(group.join('\n')).every((n) => kept.has(n));
    out.push(...(safe ? shorter : group));
  }
  return [...new Set(out)];
}

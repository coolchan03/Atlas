/**
 * The instructions a chat reply is written from come in layers: the agent or project prompt, this chat's own note, the project's memory,
 * lessons the AI learned, a study plan, the skills that apply, the thinking note. A small model reading all of them at once loses the
 * thread, and a long layer pushes the person's own question out of its memory. This puts them in one order, gives them one budget
 * (a share of the model's context), and when they do not all fit it drops the least important whole layers first and says so in the log,
 * rather than cutting one in the middle. The base prompt (who the AI is) and the chat's own note are never dropped.
 * Pure, so it is tested without a device.
 */
export interface PromptLayer {
  name: string;
  /** The text of the layer, '' when it has nothing to say this turn. */
  text: string;
  /** Higher stays when room runs out. `must` layers are always kept. */
  priority: number;
  must?: boolean;
}

/** The share of the model's context the layers beyond the base prompt may use (about three characters to a token). */
export const LAYER_SHARE = 0.4;
const CHARS_PER_TOKEN = 3;

export const layerBudgetChars = (contextTokens: number): number => Math.max(1500, Math.floor(contextTokens * CHARS_PER_TOKEN * LAYER_SHARE));

/** The layers joined in the order given, the least important whole layers left out until they fit. `dropped` names what was left out. */
export function composeLayers(base: string, layers: PromptLayer[], contextTokens: number): { text: string; dropped: string[]; sizes: Record<string, number> } {
  const present = layers.filter((l) => l.text.trim());
  const sizes: Record<string, number> = Object.fromEntries(present.map((l) => [l.name, l.text.length]));
  const budget = layerBudgetChars(contextTokens);
  const keep = new Set(present);
  const dropped: string[] = [];
  const total = () => [...keep].reduce((n, l) => n + l.text.length, 0);
  for (const l of [...present].filter((x) => !x.must).sort((a, b) => a.priority - b.priority)) {
    if (total() <= budget) break;
    keep.delete(l);
    dropped.push(l.name);
  }
  return { text: base + present.filter((l) => keep.has(l)).map((l) => l.text).join(''), dropped, sizes };
}

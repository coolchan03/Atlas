/**
 * The three layers of a look, kept apart so a person can mix them freely (spec part 8):
 * - app theme: colours, font, text size, shape, background picture, effects, motion
 * - conversation appearance: how chat messages look (Clean, Bubbles, iMessage, terminal...)
 * - workspace layout: the home layout and density
 * A skin sets all three at once as a starting point; changing one layer afterwards leaves the others alone.
 * A project may override any layer for its own screens; everything it does not set comes from the person's look.
 * Pure, so the rules are tested without a device.
 */
import type { Appearance } from './appearance';

export const THEME_KEYS = ['skin', 'palette', 'accent', 'font', 'textSize', 'cornerRadius', 'shapePreset', 'backgroundImage', 'custom', 'effects', 'motion'] as const;
export const CONVERSATION_KEYS = ['chatLayout'] as const;
export const WORKSPACE_KEYS = ['layoutMode', 'density'] as const;

export type ThemeLayer = Pick<Appearance, (typeof THEME_KEYS)[number]>;
export type ConversationLayer = Pick<Appearance, (typeof CONVERSATION_KEYS)[number]>;
export type WorkspaceLayer = Pick<Appearance, (typeof WORKSPACE_KEYS)[number]>;

const pick = <K extends keyof Appearance>(a: Appearance | undefined, keys: readonly K[]): Pick<Appearance, K> => {
  const out: Partial<Appearance> = {};
  for (const k of keys) if (a?.[k] !== undefined) (out as any)[k] = a[k];
  return out as Pick<Appearance, K>;
};

export function splitAppearance(a?: Appearance): { theme: ThemeLayer; conversation: ConversationLayer; workspace: WorkspaceLayer } {
  return { theme: pick(a, THEME_KEYS), conversation: pick(a, CONVERSATION_KEYS), workspace: pick(a, WORKSPACE_KEYS) };
}

/** Replaces one layer and keeps the other two exactly as they were. */
export function withLayer(a: Appearance | undefined, layer: 'theme' | 'conversation' | 'workspace', value: Partial<Appearance>): Appearance {
  const keys: readonly string[] = layer === 'theme' ? THEME_KEYS : layer === 'conversation' ? CONVERSATION_KEYS : WORKSPACE_KEYS;
  const kept = Object.fromEntries(Object.entries(a ?? {}).filter(([k]) => !keys.includes(k)));
  const next = Object.fromEntries(Object.entries(value).filter(([k, v]) => keys.includes(k) && v !== undefined));
  return { ...kept, ...next } as Appearance;
}

/** A project's look over the person's: only what the project set changes. Undefined override = the person's look unchanged. */
export function resolveAppearance(base: Appearance | undefined, projectOverride?: Partial<Appearance>): Appearance | undefined {
  if (!projectOverride || !Object.keys(projectOverride).length) return base;
  const set = Object.fromEntries(Object.entries(projectOverride).filter(([, v]) => v !== undefined));
  return { ...(base ?? {}), ...set };
}

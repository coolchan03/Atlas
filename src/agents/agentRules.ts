/**
 * Rules for shipped agents, shared by the agent store and pure helpers. One list keeps the gallery, the portraits
 * and the store in agreement on who is built in, who is a pal and who is hidden (specialist).
 */
import type { Agent } from './agentTypes';

export const SHIPPED_PAL_IDS: readonly string[] = ['friend', 'jock-boyfriend'];
export const SHIPPED_HIDDEN_IDS: readonly string[] = ['field-id'];
/** Shelly and Cody are always shown as Agents, never as hidden specialists. */
export const ALWAYS_AGENT_IDS: readonly string[] = ['phone-assistant', 'security-reviewer'];

/** Every agent that ships with the app. A unit test checks this list against DEFAULT_AGENTS. */
export const BUILT_IN_AGENT_IDS: readonly string[] = [
  'atlas', 'field-id', 'phone-assistant', 'writer', 'counselor', 'accountant', 'repair-helper',
  'home-chef', 'paperwork-reader', 'game-master', 'friend', 'jock-boyfriend', 'girlfriend', 'mentor',
  'coder', 'product-manager', 'security-reviewer', 'frontend-developer', 'growth-marketer',
];

/** Pals are characters for role-play and company; agents are for getting work done. */
export const isPal = (a: Pick<Agent, 'id' | 'kind'>): boolean => (a.kind ? a.kind === 'pal' : SHIPPED_PAL_IDS.includes(a.id));

/** Specialists are kept out of the chat and Home pickers. Shelly and Cody stay in the Agents list. */
export const isHiddenAgent = (a: Pick<Agent, 'id' | 'hidden'>): boolean =>
  !ALWAYS_AGENT_IDS.includes(a.id) && (!!a.hidden || SHIPPED_HIDDEN_IDS.includes(a.id));

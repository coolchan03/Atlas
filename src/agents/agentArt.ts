/**
 * Character art for agents (blueprint addendum A01-A03, T01-T03). One map gives every built-in agent a role
 * illustration from the shared Shelly art pack. A custom portrait or chosen portrait id wins first, then the
 * built-in role map, then the category fallback, and finally the product mascot.
 */
import type { ImageSourcePropType } from 'react-native';
import type { ShellyVariant } from '../assistant/ShellyArt';
import type { Agent } from './agentTypes';
import { BUILT_IN_AGENT_IDS, isHiddenAgent, isPal } from './agentRules';
import { BUILTIN_AGENT_PORTRAIT_ART } from './builtinPortraitArt';

export { BUILT_IN_AGENT_IDS } from './agentRules';

export const AGENT_PORTRAIT_VARIANTS: readonly ShellyVariant[] = [
  'mascot', 'research', 'coding', 'learning', 'planning', 'celebrate', 'review', 'writing',
  'alert', 'warning', 'urgent', 'approved', 'settings', 'desk', 'sleeping', 'joyful', 'offline',
];

export const PORTRAIT_LABELS: Record<ShellyVariant, string> = {
  mascot: 'Default', research: 'Research', coding: 'Coding', learning: 'Learning', planning: 'Planning',
  celebrate: 'Celebrate', review: 'Review', writing: 'Writing', alert: 'Alert', warning: 'Warning',
  urgent: 'Urgent', approved: 'Approved', settings: 'Settings', desk: 'Desk', sleeping: 'Sleeping', joyful: 'Joyful', offline: 'Offline',
};

/** Every prominent built-in work agent and pal has a different picture. Hidden specialists may reuse a template. */
export const BUILTIN_AGENT_PORTRAITS: Readonly<Record<string, ShellyVariant>> = {
  'phone-assistant': 'mascot',
  atlas: 'urgent',
  coder: 'coding',
  counselor: 'desk',
  writer: 'writing',
  accountant: 'review',
  'paperwork-reader': 'research',
  'field-id': 'warning',
  'repair-helper': 'settings',
  'home-chef': 'learning',
  'game-master': 'joyful',
  'security-reviewer': 'alert',
  'product-manager': 'planning',
  'frontend-developer': 'coding',
  'growth-marketer': 'celebrate',
  friend: 'joyful',
  'jock-boyfriend': 'celebrate',
  girlfriend: 'approved',
  mentor: 'planning',
};

export type AgentPortraitLike = Pick<Agent, 'id' | 'name'> & Partial<Pick<Agent,
  'kind' | 'hidden' | 'portraitId' | 'portraitUri' | 'portraitStyle' | 'favorite' | 'description'>>;

export interface ResolvedAgentPortrait {
  /** True when the image comes from a picked file instead of the bundled art pack. */
  custom: boolean;
  uri?: string;
  variant: ShellyVariant;
  portraitId: string;
  style: 'mascot' | 'portrait';
  /** Dedicated bundled picture for this built-in agent, when it has one and no portrait id override is set. */
  bundledSource?: ImageSourcePropType;
}

const BUILT_IN_IDS = new Set(BUILT_IN_AGENT_IDS);
const ALL_VARIANTS = new Set<string>(AGENT_PORTRAIT_VARIANTS);

export const isBuiltInAgent = (id: string | null | undefined): boolean => !!id && BUILT_IN_IDS.has(id);

export const isValidPortraitId = (id: string | null | undefined): id is ShellyVariant =>
  !!id && ALL_VARIANTS.has(id);

/** Plain role label for a card or preview. */
export function agentCategoryLabel(agent: AgentPortraitLike): string {
  if (isPal(agent)) return 'Pal';
  if (isHiddenAgent(agent)) return 'Specialist';
  return isBuiltInAgent(agent.id) ? 'Built-in Agent' : 'Custom Agent';
}

function categoryFallback(agent: AgentPortraitLike): ShellyVariant {
  if (!agent.id) return 'mascot';
  if (isPal(agent)) return 'joyful';
  if (isHiddenAgent(agent)) return 'review';
  return 'desk';
}

/** The portrait id shown for an agent: chosen id, built-in role art, category fallback, then the mascot. */
export function agentPortraitId(agent: AgentPortraitLike): string {
  if (isValidPortraitId(agent.portraitId)) return agent.portraitId;
  const builtIn = BUILTIN_AGENT_PORTRAITS[agent.id];
  if (builtIn) return builtIn;
  return categoryFallback(agent) ?? 'mascot';
}

/** The Shelly variant used for this agent. */
export function agentPortraitVariant(agent: AgentPortraitLike): ShellyVariant {
  return agentPortraitId(agent) as ShellyVariant;
}

/** Resolve a custom image, a chosen variant, dedicated built-in art, or the fallback variant. */
export function resolveAgentPortrait(agent: AgentPortraitLike): ResolvedAgentPortrait {
  const variant = agentPortraitVariant(agent);
  const style = agent.portraitStyle === 'portrait' ? 'portrait' : 'mascot';
  const wantsDedicated = !isValidPortraitId(agent.portraitId) && isBuiltInAgent(agent.id);
  const bundledSource = wantsDedicated ? BUILTIN_AGENT_PORTRAIT_ART[agent.id] : undefined;
  const uri = typeof agent.portraitUri === 'string' ? agent.portraitUri.trim() : '';
  if (uri) return { custom: true, uri, variant, portraitId: variant, style, bundledSource };
  return { custom: false, variant, portraitId: variant, style, bundledSource };
}

/** Clear names for what a Home entry is, so tools and mini apps are not mixed together. Pure. */
export type HomeItemKind = 'ai-tool' | 'mini-app';

const AI_TOOL_KEYS = new Set(['chat', 'agent', 'coding']);

/** Chat, Agent mode and Coding are AI Tools. An independent screen or made widget is a Mini App. */
export function homeTileKind(key: string, action?: string, isWidget = false): HomeItemKind {
  if (isWidget) return 'mini-app';
  if (AI_TOOL_KEYS.has(key) || action === 'agent' || action === 'coding') return 'ai-tool';
  return 'mini-app';
}

export const homeKindLabel = (kind: HomeItemKind): string => (kind === 'ai-tool' ? 'AI Tool' : 'Mini App');

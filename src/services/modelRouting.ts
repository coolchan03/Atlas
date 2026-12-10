export interface RoutingConfig {
  enabled: boolean;
  quickModelId: string | null;
  deepModelId: string | null;
  /** A hosted model may take long jobs. Off until the person allows it. */
  allowRemote: boolean;
}
export const DEFAULT_ROUTING: RoutingConfig = { enabled: false, quickModelId: null, deepModelId: null, allowRemote: false };
export function normalizeRouting(value: unknown): RoutingConfig {
  const v = value && typeof value === 'object' ? value as Partial<RoutingConfig> : {};
  const modelId = (x: unknown) => typeof x === 'string' && x.trim() ? x.slice(0, 500) : null;
  return { enabled: v.enabled === true, quickModelId: modelId(v.quickModelId), deepModelId: modelId(v.deepModelId), allowRemote: v.allowRemote === true };
}
export type RouteIntent = 'quick' | 'deep' | 'keep';
export function textRouteIntent(text: string): RouteIntent {
  const q = text.trim();
  if (!q) return 'keep';
  if (q.length > 850 || /\b(?:analy[sz]\w*|audit|debug|derive|research|calculate|reconcile|forecast|tax|accounting|compare|refactor|implement|prove|explain\s+why|step[ -]by[ -]step|trade[ -]?offs)\b/i.test(q) || (q.match(/\?/g)?.length ?? 0) >= 3) return 'deep';
  if (q.length <= 250 && /^(?:hi|hello|hey|thanks|thank you)[!. ]*$/i.test(q)) return 'quick';
  if (q.length <= 350 && /^(?:please\s+)?(?:define|translate|rewrite|paraphrase|correct the spelling|give me a short|briefly summarize|what is|who is)\b/i.test(q)) return 'quick';
  return 'keep';
}
export function chooseTextModel(config: RoutingConfig, input: { text: string; currentId: string | null; installedIds: readonly string[] }): string | undefined {
  const { text, currentId, installedIds } = input;
  if (!config.enabled || !currentId || !installedIds.includes(currentId)) return undefined;
  const intent = textRouteIntent(text);
  const id = intent === 'quick' ? config.quickModelId : intent === 'deep' ? config.deepModelId : null;
  return id && id !== currentId && installedIds.includes(id) ? id : undefined;
}

export type JobSize = 'short' | 'long';
export type RouteTarget = { kind: 'local' | 'remote'; modelId: string } | { kind: 'keep' };

/**
 * Where a job runs. Short private work uses the quick on-device model. A long job prefers the larger on-device model; a hosted model
 * is used only when the person allowed it, so with remote disallowed this never returns a remote target.
 */
export function chooseJobRoute(input: { job: JobSize; config: RoutingConfig; currentId: string | null; installedIds: readonly string[]; remoteId: string | null }): RouteTarget {
  const { job, config, currentId, installedIds, remoteId } = input;
  if (!config.enabled) return { kind: 'keep' };
  const local = (id: string | null): RouteTarget => (id && id !== currentId && installedIds.includes(id) ? { kind: 'local', modelId: id } : { kind: 'keep' });
  if (job === 'short') return local(config.quickModelId);
  const deep = local(config.deepModelId);
  if (deep.kind === 'local') return deep;
  if (config.allowRemote && remoteId) return { kind: 'remote', modelId: remoteId };
  return { kind: 'keep' };
}

export type RoutingOutcome ='switched' | 'fallback' | 'cancelled';
/** Run only through the ordinary model loader. Never force-load, download, or send prompts to a server. */
export async function applyLocalRoute(io: {
  load: () => Promise<void>;
  stillCurrent: () => boolean;
  ready: () => boolean;
  select: () => void;
}): Promise<RoutingOutcome> {
  if (!io.stillCurrent()) return 'cancelled';
  try { await io.load(); }
  catch { return io.stillCurrent() ? 'fallback' : 'cancelled'; }
  if (!io.stillCurrent()) return 'cancelled';
  if (!io.ready()) return 'fallback';
  io.select();
  return 'switched';
}

/** Pure policy. Only measured candidates can win, and both switch and restore costs count. */
export interface RouteCandidate {
  id: string;
  eligible: boolean;
  context: number;
  prefill: number;
  decode: number;
  samples: number;
  loadMs: number;
}
export interface BackgroundWorkload { promptTokens: number; outputTokens: number; contextNeeded: number }
interface RouteRequest extends BackgroundWorkload { chatId: string; residentId: string | null; candidates: RouteCandidate[] }
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
function estimate(c: RouteCandidate, request: RouteRequest, restoreMs: number): number {
  if (!c.eligible || !positive(c.samples) || c.samples < 3 || !positive(c.context) || !positive(c.prefill) || !positive(c.decode) || !positive(c.loadMs) || c.context < request.contextNeeded) return Infinity;
  const load = c.id === request.residentId ? 0 : c.loadMs;
  return (load + (c.id === request.chatId ? 0 : restoreMs)) / 1000 + request.promptTokens / c.prefill + request.outputTokens / c.decode;
}
export function chooseBackgroundRoute(request: RouteRequest): string | null {
  if (![request.promptTokens, request.outputTokens, request.contextNeeded].every(positive)) return null;
  const baseline = request.candidates.find(c => c.id === request.chatId);
  if (!baseline) return null;
  const chatSeconds = estimate(baseline, request, baseline.loadMs);
  if (!Number.isFinite(chatSeconds)) return null;
  let best: string | null = null;
  let bestSeconds = chatSeconds - Math.max(3, chatSeconds * 0.15);
  for (const c of request.candidates) {
    if (c.id === request.chatId) continue;
    const seconds = estimate(c, request, baseline.loadMs);
    if (seconds < bestSeconds) { best = c.id; bestSeconds = seconds; }
  }
  return best;
}

/** Route trace recorder for test builds: records route transitions without chat text or params with content. */
export interface RouteTraceEvent { from: string | null; action: 'start' | 'navigate' | 'back' | 'reset'; to: string; at: number }

const SENSITIVE_KEYS = /text|message|content|prompt|title|query|draft/i;

export function sanitizeRouteParams(params: unknown): Record<string, string | number | boolean> {
  if (!params || typeof params !== 'object') return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.test(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') out[key] = value;
  }
  return out;
}

export function createRouteTracer(now: () => number = Date.now) {
  const events: RouteTraceEvent[] = [];
  let current: string | null = null;
  return {
    record(from: string | null, action: RouteTraceEvent['action'], to: string): void {
      const at = now();
      events.push({ from: from ?? current, action, to, at });
      current = to;
      if (events.length > 500) events.splice(0, events.length - 500);
    },
    get events(): RouteTraceEvent[] { return [...events]; },
    get current(): string | null { return current; },
  };
}

export function routeTraceProblems(events: RouteTraceEvent[], registered: string[]): string[] {
  const known = new Set(registered);
  const problems: string[] = [];
  events.forEach((event, i) => {
    if (!known.has(event.to)) problems.push(`Step ${i + 1}: unknown route "${event.to}".`);
    if (i > 0 && event.from !== events[i - 1].to) problems.push(`Step ${i + 1}: duplicate or skipped transition from "${event.from}" to "${event.to}".`);
    if (i > 0 && event.action !== 'reset' && event.to === event.from) problems.push(`Step ${i + 1}: dead-end action stayed on "${event.to}".`);
  });
  return problems;
}

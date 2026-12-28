/**
 * Typed event catalog shared by hooks, webhooks and automations. Every event has a version, run and project identity,
 * origin and a small payload. Preflight events can change an action; notification events only report what happened.
 * Pure, so event checks and redaction are tested without a device.
 */
export const EVENT_CATALOG = [
  { name: 'draft.saved', area: 'Composer', version: 1, preflight: false },
  { name: 'prompt.rewriteRequested', area: 'Composer', version: 1, preflight: true },
  { name: 'prompt.applied', area: 'Composer', version: 1, preflight: false },
  { name: 'message.beforeSend', area: 'Composer', version: 1, preflight: true },
  { name: 'message.sent', area: 'Composer', version: 1, preflight: false },
  { name: 'run.started', area: 'Agent', version: 1, preflight: false },
  { name: 'step.completed', area: 'Agent', version: 1, preflight: false },
  { name: 'run.paused', area: 'Agent', version: 1, preflight: false },
  { name: 'run.resumed', area: 'Agent', version: 1, preflight: false },
  { name: 'run.failed', area: 'Agent', version: 1, preflight: false },
  { name: 'run.finished', area: 'Agent', version: 1, preflight: false },
  { name: 'run.cancelled', area: 'Agent', version: 1, preflight: false },
  { name: 'tool.beforeCall', area: 'Tools', version: 1, preflight: true },
  { name: 'approval.requested', area: 'Tools', version: 1, preflight: false },
  { name: 'approval.decided', area: 'Tools', version: 1, preflight: false },
  { name: 'tool.completed', area: 'Tools', version: 1, preflight: false },
  { name: 'tool.failed', area: 'Tools', version: 1, preflight: false },
  { name: 'file.imported', area: 'Files', version: 1, preflight: false },
  { name: 'extraction.failed', area: 'Files', version: 1, preflight: false },
  { name: 'document.saved', area: 'Files', version: 1, preflight: false },
  { name: 'export.validated', area: 'Files', version: 1, preflight: false },
  { name: 'backup.completed', area: 'Files', version: 1, preflight: false },
  { name: 'download.started', area: 'Models', version: 1, preflight: false },
  { name: 'download.failed', area: 'Models', version: 1, preflight: false },
  { name: 'model.imported', area: 'Models', version: 1, preflight: false },
  { name: 'model.loaded', area: 'Models', version: 1, preflight: false },
  { name: 'model.unloaded', area: 'Models', version: 1, preflight: false },
  { name: 'memory.low', area: 'Models', version: 1, preflight: false },
  { name: 'chapter.saved', area: 'Book', version: 1, preflight: false },
  { name: 'critique.completed', area: 'Book', version: 1, preflight: false },
  { name: 'revision.ready', area: 'Book', version: 1, preflight: false },
  { name: 'editor.approved', area: 'Book', version: 1, preflight: false },
  { name: 'pdf.validated', area: 'Book', version: 1, preflight: false },
  { name: 'project.opened', area: 'Projects', version: 1, preflight: false },
  { name: 'task.due', area: 'Projects', version: 1, preflight: false },
  { name: 'schedule.triggered', area: 'Projects', version: 1, preflight: false },
  { name: 'connection.expired', area: 'Projects', version: 1, preflight: false },
  { name: 'webhook.received', area: 'Projects', version: 1, preflight: false },
  { name: 'sync.conflict', area: 'Projects', version: 1, preflight: false },
] as const;

export type EventName = (typeof EVENT_CATALOG)[number]['name'];
export type EventOrigin = 'composer' | 'agent' | 'tool' | 'skill' | 'file' | 'model' | 'book' | 'project' | 'schedule' | 'connection' | 'webhook';

export interface EventEnvelope {
  id: string;
  name: EventName;
  version: number;
  runId: string;
  projectId: string | null;
  origin: EventOrigin;
  at: number;
  /** True for an event that runs before an action and may stop or change it. */
  preflight: boolean;
  /** Extra private/incognito flag; private events must never reach persistent hooks or external logs. */
  private?: boolean;
  payload: Record<string, unknown>;
}

const BY_NAME = new Map(EVENT_CATALOG.map((item) => [item.name, item]));

/** The catalog entry for one event name, or undefined when the name is unknown. */
export function eventDefinition(name: string) {
  return BY_NAME.get(name as EventName);
}

/** True when a value is a catalog event name. */
export function isEventName(name: string): name is EventName {
  return BY_NAME.has(name as EventName);
}

/** Checks an event envelope. Returns a plain problem, or null when it is well formed. */
export function validateEvent(event: Partial<EventEnvelope>): string | null {
  if (!event || typeof event !== 'object') return 'The event must be an object.';
  const def = event.name ? eventDefinition(event.name) : undefined;
  if (!def) return 'The event name is not in the catalog.';
  if (typeof event.id !== 'string' || !event.id.trim()) return 'The event needs an id, so a repeated event can be recognized.';
  if (typeof event.runId !== 'string' || !event.runId.trim()) return 'The event needs a run id.';
  if (typeof event.version !== 'number' || event.version < 1) return 'The event needs a version.';
  if (event.version !== def.version) return `This app expects ${event.name} version ${def.version}, but version ${event.version} arrived.`;
  if (!event.origin || typeof event.origin !== 'string') return 'The event needs an origin.';
  if (!event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) return 'The event payload must be an object.';
  if (event.payload.private === true || event.private === true) return 'Private content cannot enter the event system.';
  return null;
}

/** Makes an envelope with catalog defaults. Throws when the name is unknown or required ids are missing. */
export function makeEvent(input: {
  id: string;
  name: EventName;
  runId: string;
  projectId?: string | null;
  origin: EventOrigin;
  payload?: Record<string, unknown>;
  at?: number;
  private?: boolean;
}): EventEnvelope {
  const def = eventDefinition(input.name);
  if (!def) throw new Error('Unknown event name.');
  const event: EventEnvelope = {
    id: input.id,
    name: input.name,
    version: def.version,
    runId: input.runId,
    projectId: input.projectId ?? null,
    origin: input.origin,
    at: input.at ?? Date.now(),
    preflight: def.preflight,
    ...(input.private ? { private: true } : {}),
    payload: input.payload ?? {},
  };
  const problem = validateEvent(event);
  if (problem) throw new Error(problem);
  return event;
}

const SECRET_KEY = /token|secret|password|passphrase|api[_-]?key|authorization|cookie|credential/i;
const PRIVATE_KEY = /^(content|text|prompt|message|answer|transcript|body|plan|reasoning|thought|draft|notes?)$/i;

function redactValue(key: string, value: unknown, depth: number): unknown {
  if (SECRET_KEY.test(key)) return '[removed secret]';
  if (depth > 0 && PRIVATE_KEY.test(key)) return '[removed private text]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redactValue('', item, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      out[childKey] = redactValue(childKey, child, depth + 1);
    }
    return out;
  }
  return value;
}

/** A redacted payload for a preview, dry run or activity log. Secrets and message text are never shown. */
export function redactEventPayload(payload: Record<string, unknown>): Record<string, unknown> {
  return redactValue('', payload, 0) as Record<string, unknown>;
}

/** The small payload that is safe to record in history: identity, kind and outcome only. */
export function eventSummary(event: EventEnvelope): Record<string, unknown> {
  return {
    id: event.id, name: event.name, version: event.version, runId: event.runId, projectId: event.projectId,
    origin: event.origin, at: event.at, preflight: event.preflight,
  };
}

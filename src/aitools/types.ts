/**
 * What every AI tool declares, whether it ships with Atlas or the AI wrote it: a name and description, the inputs it takes (checked
 * before it runs), what it gives back, which permissions it needs, whether the person must say yes first, and whether it is available
 * right now. One contract for all of them is what lets the AI find a tool by what it needs, call it safely and get back a short result.
 */

export interface Schema {
  type: 'number' | 'integer' | 'string' | 'boolean' | 'array' | 'object' | 'any';
  description?: string;
  required?: boolean;
  enum?: Array<string | number>;
  items?: Schema;
  properties?: Record<string, Schema>;
  min?: number;
  max?: number;
  maxLength?: number;
}

/** What a tool may do beyond computing. Only 'compute' (no I/O at all) is granted without asking. */
type Permission = 'compute' | 'files.read' | 'files.write' | 'network' | 'device';

/** What a call is allowed to use, supplied by whoever makes the call. */
export interface ToolContext {
  signal?: AbortSignal;
  /** Asks the person; resolves true only if they say yes. Without it, a tool that needs a yes is refused. */
  confirm?: (title: string, message: string) => Promise<boolean>;
  /** Text files the person authorised for this call, by name. */
  files?: Record<string, string>;
}

export interface ToolSpec {
  name: string;
  description: string;
  /** Words that help find the tool when a request does not use its name. */
  tags?: string[];
  input: Record<string, Schema>;
  /** What comes back, in one line (shown when the tool is looked up). */
  output: string;
  permissions: Permission[];
  /** The person must say yes before it runs (for anything destructive, financial or visible to others). */
  confirm?: boolean;
  /** How long the registry waits for the tool, in milliseconds (default 10 seconds). null means no limit: for a tool that waits for the person or has its own time limit. */
  timeoutMs?: number | null;
  /** The tool asks the person itself (a native question that shows the exact action), so the registry does not ask a second time. */
  ownConfirm?: boolean;
  /** A reason the tool cannot run right now (no model, no device), or null. */
  available?: () => string | null;
  run: (args: Record<string, any>, ctx: ToolContext) => unknown | Promise<unknown>;
}

export type ToolOutcome = { ok: true; result: unknown } | { ok: false; error: string };

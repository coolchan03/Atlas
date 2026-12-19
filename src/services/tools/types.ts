export interface ToolDefinition {
  id: string;
  name: string;
  displayName: string;
  description: string;
  icon: string;
  parameters: Record<string, ToolParameter>;
  requiresNetwork?: boolean;
  /** Offered only in the Windows app (it needs the desktop shell). Android and the web never list it or send it to the model. */
  windowsOnly?: boolean;
  /** Retained for old chats and direct calls, but not exposed in the current model or capability picker. */
  hidden?: boolean;
  /** A description built when the tool list is sent (for a tool whose options change, such as which agents can be asked). Falls back to `description`. */
  describe?: () => string;
}

interface ToolParameter {
  type: string;
  description: string;
  required?: boolean;
  enum?: string[];
}

export interface ToolCall {
  id?: string;
  name: string;
  arguments: Record<string, any>;
  /** userMessage is the person's own message for this turn, used only to auto-allow a tool they clearly asked for. */
  context?: { projectId?: string; conversationId?: string; userMessage?: string };
  /** Aborted when the call times out or the turn is cancelled. Tools that do I/O stop on it, and nothing is written after it aborts. */
  signal?: AbortSignal;
  /** Set by the one-prompt batch for several tool calls in one reply: run this call once, or refuse it. */
  approvalGrant?: 'once' | 'deny';
}

/** How a tool call resolved. The loop sets this for EVERY call so the model and UI
 *  get an unambiguous signal — a failure or empty result is never mistaken for a
 *  successful one. */
type ToolResultStatus = 'ok' | 'empty' | 'error';

/** Coarse failure cause, so the model/UI can tell "retry might help" (timeout/network)
 *  from "the call was wrong" (validation/not-found) from an internal bug. */
export type ToolErrorCategory = 'timeout' | 'network' | 'validation' | 'not-found' | 'internal';

export interface ToolResult {
  toolCallId?: string;
  name: string;
  content: string;
  error?: string;
  /** Set when status==='error'. */
  errorCategory?: ToolErrorCategory;
  /** Derived/normalized by the loop (normalizeToolResult): ok | empty | error. */
  status?: ToolResultStatus;
  durationMs: number;
}

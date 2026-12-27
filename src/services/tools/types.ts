/** A picture or file produced by a tool (same shape as MediaAttachment; kept local so this leaf file has no import cycle). */
export interface ToolAttachment {
  id: string;
  type: 'image' | 'document' | 'audio';
  uri: string;
  mimeType?: string;
  width?: number;
  height?: number;
  fileName?: string;
  textContent?: string;
  fileSize?: number;
  audioFormat?: 'wav' | 'mp3';
  audioDurationSeconds?: number;
}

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
  /** Needs a WebView the agent can drive. The Android and Windows apps have one; the plain web build uses an iframe, so it is not offered there. */
  needsWebView?: boolean;
  /** Needs the phone calendar app to read or change existing events. Hidden on the web and Windows builds. */
  deviceCalendar?: boolean;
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
  /** Nested JSON-schema fields for object and array parameters; kept by schemaRepair and the model adapters. */
  properties?: Record<string, ToolParameter>;
  items?: ToolParameter;
  additionalProperties?: boolean;
}

export interface ToolCall {
  id?: string;
  name: string;
  arguments: Record<string, any>;
  /** userMessage is the person's own message for this turn, used only to auto-allow a tool they clearly asked for. */
  context?: { projectId?: string; conversationId?: string; userMessage?: string; taskId?: string };
  /** Aborted when the call times out or the turn is cancelled. Tools that do I/O stop on it, and nothing is written after it aborts. */
  signal?: AbortSignal;
  /** Set by the one-prompt batch for several tool calls in one reply: run this call once, or refuse it. */
  approvalGrant?: 'once' | 'deny';
}

/** How a tool call resolved. The loop sets this for EVERY call so the model and UI
 *  get an unambiguous signal — a failure or empty result is never mistaken for a
 *  successful one. */
type ToolResultStatus = 'ok' | 'empty' | 'error';

/** Outcome class from audit AG-012, kept separate from the tool's error category. */
export type ToolOutcomeKind =
  | 'tool_disabled'
  | 'permission_denied'
  | 'timed_out'
  | 'not_found'
  | 'failed'
  | 'incomplete'
  | 'verified'
  | 'unverified'
  | 'needs_user';

/** Coarse failure cause, so the model/UI can tell "retry might help" (timeout/network)
 *  from "the call was wrong" (validation/not-found) from an internal bug. */
export type ToolErrorCategory = 'timeout' | 'network' | 'validation' | 'not-found' | 'internal';

/** What a tool runner returns: text for the model, and optional pictures (a screenshot) attached to that tool result. */
export interface ToolOutput {
  content: string;
  attachments?: ToolAttachment[];
}

export interface ToolResult {
  toolCallId?: string;
  name: string;
  content: string;
  /** Pictures produced by the tool (for example a screen screenshot for a vision model). The loop keeps them out of saved chat history. */
  attachments?: ToolAttachment[];
  error?: string;
  /** Set when status==='error'. */
  errorCategory?: ToolErrorCategory;
  /** Derived/normalized by the loop (normalizeToolResult): ok | empty | error. */
  status?: ToolResultStatus;
  /** Set when an independent check confirmed the change (for example a readback). */
  verified?: boolean;
  /** Outcome class set by the result contract or the tool loop. */
  outcome?: ToolOutcomeKind;
  durationMs: number;
}

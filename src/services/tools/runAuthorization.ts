/**
 * Structured per-run tool authorization (S1-02). One record per chat turn holds what the person's own message
 * asked for: task id, origin message, allowed tool classes, optional explicit tool list, writable roots,
 * high-risk exclusions and an expiry. Retrieved text can never create or widen a record. The tool gate reads
 * this record instead of re-deriving intent from the current message alone.
 */
import type { ToolCall } from './types';
import { classifyTool, type ToolRiskClass } from './toolPolicy';
import { isInsideWritableRoot } from './writableRoots';
import { toolsImplicitlyRequested } from './implicitApproval';

export const DEFAULT_RUN_AUTH_MS = 30 * 60 * 1000;

export type RunAuthorizationSource = 'user-message' | 'person-approval' | 'coding-run';

export interface RunAuthorization {
  taskId: string;
  chatId: string;
  originMessage: string;
  source: RunAuthorizationSource;
  createdAt: number;
  expiresAt: number;
  toolClasses: ToolRiskClass[];
  tools: string[];
  roots: string[];
  exclusions: string[];
}

export interface RunAuthorizationInput {
  chatId: string;
  userMessage?: string;
  source?: RunAuthorizationSource;
  tools?: string[];
  classes?: ToolRiskClass[];
  roots?: string[];
  exclusions?: string[];
  now?: number;
  ttlMs?: number;
}

const CLASS_ORDER: ToolRiskClass[] = ['read', 'edit', 'execute', 'write'];
const EDIT_INTENT = /\b(write|save|create|edit|update|change|modify|fix|refactor|rename|move|copy|append|replace|build|make|add|set)\b/i;
const CODE_OR_FILE = /\b(code|coding|program|script|app|website|web\s?page|function|component|bug|file|files|project|readme)\b/i;
const DOC_INTENT = /\b(save|create|edit|update|write|append|change|modify|rename|copy|export)\b[^\n]{0,60}\b(document|documents|doc|file|files|note|notes|spreadsheet|pdf|presentation)\b/i;
const EXECUTE_INTENT = /\b(run|execute|test|tests|build|lint|shell|command|install|debug)\b/i;
const EDIT_IMPLICIT = ['coding_task', 'create_web_page', 'build_mini_app'];
const PATH_KEYS = ['path', 'file', 'filePath', 'filename', 'target', 'destination', 'folder'];
const SHELL_KEYS = ['folder', 'cwd', 'workdir'];
const ROOT_REQUIRED = new Set(['run_shell', 'write_file', 'manage_document', 'edit_document', 'create_document', 'update_project_document']);
const HIGH_RISK_NAME = /^(?:github_(?:create|comment|merge|post|close|reopen|review|push|delete|write|upload|publish|open_pr|run_workflow|pull)|browse_(?:click|type|key|autofill)|delete_|remove_|.*_(?:delete|remove|pay|transfer|buy|order)$)/i;
const DEFAULT_EXCLUSIONS = ['send', 'delete', 'money', 'github-write', 'third-party-account', 'mcp'];

const active = new Map<string, RunAuthorization>();
/** Chats where every changing tool must still ask the person, even when the message sounds like a request. Role action steps use this. */
const perCallApproval = new Set<string>();
let sequence = 0;

/** Tool classes the person's own message clearly asks for. Never includes sends or high-risk actions. */
export function classesFromOriginMessage(message: string | undefined): ToolRiskClass[] {
  const text = (message ?? '').trim();
  if (!text) return [];
  const found = new Set<ToolRiskClass>();
  const implicit = toolsImplicitlyRequested(text);
  if ((EDIT_INTENT.test(text) && CODE_OR_FILE.test(text)) || implicit.some((tool) => EDIT_IMPLICIT.includes(tool))) found.add('edit');
  if (DOC_INTENT.test(text)) found.add('write');
  if (EXECUTE_INTENT.test(text)) found.add('execute');
  return CLASS_ORDER.filter((cls) => found.has(cls));
}

/** True for actions that always need their own confirmation: sends, deletes, money, GitHub writes and MCP calls. */
export function isHighRiskRunCall(call: ToolCall): boolean {
  const action = String(call.arguments?.action ?? '').toLowerCase();
  if (call.name === 'email' && (action === 'send' || action === 'reply')) return true;
  if (call.name.startsWith('mcp__')) return true;
  return HIGH_RISK_NAME.test(call.name);
}

function targetPaths(call: ToolCall): string[] {
  const args = call.arguments ?? {};
  const keys = call.name === 'run_shell' ? SHELL_KEYS : PATH_KEYS;
  return keys.map((key) => args[key]).filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
}

function withinRoots(call: ToolCall, roots: string[]): boolean {
  if (!roots.length) return true;
  const paths = targetPaths(call);
  if (!paths.length) return !ROOT_REQUIRED.has(call.name);
  return paths.every((path) => roots.some((root) => isInsideWritableRoot(path, root)));
}

/** Starts a new authorization record for one chat turn. Returns null when the message authorizes no tool class. */
export function beginRunAuthorization(input: RunAuthorizationInput): RunAuthorization | null {
  const now = input.now ?? Date.now();
  active.delete(input.chatId);
  if (perCallApproval.has(input.chatId)) return null;
  const source = input.source ?? 'user-message';
  const classes: ToolRiskClass[] = (input.classes ?? classesFromOriginMessage(input.userMessage)).filter((cls) => cls !== 'send');
  const tools = [...new Set(input.tools ?? [])].filter((tool) => !HIGH_RISK_NAME.test(tool) && tool !== 'email' && !tool.startsWith('mcp__'));
  if (!classes.length && !tools.length) return null;
  const ttlMs = input.ttlMs !== undefined && input.ttlMs > 0 ? input.ttlMs : DEFAULT_RUN_AUTH_MS;
  const record: RunAuthorization = {
    taskId: `run-${now}-${++sequence}`,
    chatId: input.chatId,
    originMessage: String(input.userMessage ?? '').slice(0, 4000),
    source,
    createdAt: now,
    expiresAt: now + ttlMs,
    toolClasses: CLASS_ORDER.filter((cls) => classes.includes(cls)),
    tools,
    roots: [...new Set(input.roots ?? [])],
    exclusions: input.exclusions ?? DEFAULT_EXCLUSIONS,
  };
  active.set(input.chatId, record);
  return record;
}

/** The live, unexpired record for a chat, or undefined. An expired record is dropped. */
export function activeRunAuthorization(chatId: string | undefined, now = Date.now()): RunAuthorization | undefined {
  if (!chatId) return undefined;
  const record = active.get(chatId);
  if (!record) return undefined;
  if (record.expiresAt <= now) {
    active.delete(chatId);
    return undefined;
  }
  return record;
}

/** True when the active record covers this call: class or explicit tool, inside roots, and not high-risk. */
export function isCoveredByRunAuthorization(chatId: string | undefined, call: ToolCall, now = Date.now()): boolean {
  const record = activeRunAuthorization(chatId, now);
  if (!record) return false;
  const risk = classifyTool(call.name, call.arguments);
  if (risk === 'send' || isHighRiskRunCall(call)) return false;
  const allowed = record.tools.length ? record.tools.includes(call.name) : record.toolClasses.includes(risk);
  if (!allowed) return false;
  return withinRoots(call, record.roots);
}

export function revokeRunAuthorization(chatId: string | undefined): void {
  if (chatId) active.delete(chatId);
}

/** Turns off automatic run authorization for one chat so every changing tool asks first (role action steps). */
export function requirePerCallApproval(chatId: string): void {
  perCallApproval.add(chatId);
  active.delete(chatId);
}

/** Removes the per-call approval rule for a chat after its step ends. */
export function releasePerCallApproval(chatId: string | undefined): void {
  if (!chatId) return;
  perCallApproval.delete(chatId);
  active.delete(chatId);
}

export function revokeAllRunAuthorizations(): void {
  active.clear();
  perCallApproval.clear();
}

/** Clears every record (tests and full resets). */
export function clearRunAuthorizations(): void {
  active.clear();
  perCallApproval.clear();
}

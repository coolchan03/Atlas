/**
 * Transparent approvals and grants (audit H09). Every request and saved yes explains the exact resource, the
 * side effect, what data leaves the device, how long the permission lasts and how to take it back.
 */
import { classifyTool, type ToolRiskClass } from '../services/tools/toolPolicy';

export type ApprovalScopeKind = 'once' | 'chat' | 'run' | 'always' | 'job' | 'unknown';

export interface ApprovalTarget {
  tool: string;
  args?: Record<string, unknown>;
  inputSummary?: string;
  scope?: ApprovalScopeKind;
  expiresAt?: number;
}

export interface ApprovalExplanation {
  tool: string;
  risk: ToolRiskClass;
  riskLabel: string;
  resource: string;
  sideEffect: string;
  dataTransmitted: string;
  scope: string;
  duration: string;
  revocable: boolean;
  summary: string;
}

const RISK_LABEL: Record<ToolRiskClass, string> = {
  read: 'Read only',
  edit: 'Local change',
  network: 'Web read',
  execute: 'Runs code or commands',
  write: 'Changes saved data',
  send: 'Sends outside this device',
  'sensitive-read': 'Reads private data',
};

const SIDE_EFFECT: Record<ToolRiskClass, string> = {
  read: 'Reads data only; nothing is changed.',
  edit: 'Writes files or drafts in the project folder.',
  network: 'Sends a request to the web address and receives its content.',
  execute: 'Runs code or commands on this device, which can change files or state on it.',
  write: 'Changes saved data on this device or in a service.',
  send: 'Sends or submits something outside this device. This cannot be undone.',
  'sensitive-read': 'Reads private device data.',
};

const RESOURCE_KEYS = ['path', 'file', 'filePath', 'filename', 'url', 'href', 'link', 'site', 'host', 'to', 'recipient', 'recipients', 'email', 'address', 'query', 'name', 'title', 'skill', 'folder', 'directory'];

const SCOPE_TEXT: Record<ApprovalScopeKind, string> = {
  once: 'This call only, once.',
  chat: 'This chat, until you remove it.',
  run: 'This coding chat until you remove it.',
  always: 'Every chat, until you remove it.',
  job: 'This job, through one scoped grant.',
  unknown: 'One call, unless you choose a wider scope.',
};

const DURATION_TEXT: Record<ApprovalScopeKind, string> = {
  once: 'Ends when this call finishes.',
  chat: 'Stays until you remove it in Work center or clear approvals.',
  run: 'Stays until you remove it in Work center or clear approvals.',
  always: 'Stays in every chat until you remove it in Work center or clear approvals.',
  job: 'Ends when the job uses it or it expires.',
  unknown: 'Ends when this call finishes.',
};

const clip = (text: string, limit = 110): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
};

function resourceFromArgs(args: Record<string, unknown> | undefined): string {
  if (!args) return '';
  for (const key of RESOURCE_KEYS) {
    const value = args[key];
    if (typeof value === 'string' && value.trim()) return clip(value);
    if (Array.isArray(value)) {
      const parts = value.filter((entry) => typeof entry === 'string' && entry.trim()).slice(0, 3);
      if (parts.length) return clip(parts.join(', '));
    }
  }
  return '';
}

function hostOfResource(resource: string): string {
  const match = resource.match(/^https?:\/\/([^/?#]+)/i);
  return match ? match[1] : resource;
}

/** Plain words for what the tool will touch. Pure. */
export function explainResource(tool: string, args?: Record<string, unknown>, inputSummary?: string): string {
  const fromArgs = resourceFromArgs(args);
  if (fromArgs) return fromArgs;
  if (inputSummary?.trim()) return clip(inputSummary);
  return `The target named by ${tool}`;
}

/** Plain words about what leaves the device for this tool. Pure. */
export function explainDataTransmitted(tool: string, risk: ToolRiskClass, resource: string): string {
  if (risk === 'network') return `A request goes to ${hostOfResource(resource)} and the page or result comes back.`;
  if (risk === 'send') return `The approved content and its destination (${resource}) are sent outside this device.`;
  if (risk === 'execute') return 'Runs on this device. Commands can read files and use the network as you.';
  return 'Nothing is sent off this device by this step.';
}

/** Full explanation for one pending request or granted action. Pure. */
export function explainApproval(target: ApprovalTarget): ApprovalExplanation {
  const risk = classifyTool(target.tool, target.args);
  const scope = target.scope ?? 'unknown';
  const resource = explainResource(target.tool, target.args, target.inputSummary);
  const sideEffect = SIDE_EFFECT[risk];
  const dataTransmitted = explainDataTransmitted(target.tool, risk, resource);
  const scopeText = SCOPE_TEXT[scope];
  const duration = target.expiresAt && scope === 'job'
    ? `Ends at ${new Date(target.expiresAt).toLocaleTimeString()} or when the job uses it.`
    : DURATION_TEXT[scope];
  return {
    tool: target.tool,
    risk,
    riskLabel: RISK_LABEL[risk],
    resource,
    sideEffect,
    dataTransmitted,
    scope: scopeText,
    duration,
    revocable: scope === 'chat' || scope === 'run' || scope === 'always',
    summary: `${RISK_LABEL[risk]}: ${sideEffect} Target: ${resource}. ${scopeText}`,
  };
}

export interface PendingApprovalInput {
  tool: string;
  risk?: ToolRiskClass;
  inputSummary?: string;
  chatId?: string;
  items?: Array<{ tool: string; inputSummary?: string }>;
}

/** Explanation for a pending approval prompt: the person can choose this call, this chat or every chat. Pure. */
export function explainPendingApproval(request: PendingApprovalInput): ApprovalExplanation {
  const base = explainApproval({ tool: request.tool, inputSummary: request.inputSummary, scope: 'unknown' });
  if (request.items && request.items.length > 1) {
    const labels = request.items.map((item) => {
      const summary = item.inputSummary ? ` (${clip(item.inputSummary, 50)})` : '';
      return `"${item.tool}"${summary}`;
    });
    const more = labels.length > 4 ? '; and more' : '';
    return {
      ...base,
      resource: `${request.items.length} actions: ${labels.slice(0, 4).join('; ')}${more}`,
      scope: 'You choose: this call only, this chat, or every chat (except send tools).',
      duration: 'Once, until you remove it in Work center, or until you clear approvals.',
    };
  }
  return {
    ...base,
    scope: request.chatId ? 'You choose: this call only, this chat, or every chat (except send tools).' : 'This call only, once.',
    duration: request.chatId ? 'Once, until you remove it in Work center, or until you clear approvals.' : 'Ends when this call finishes.',
  };
}

export interface SavedGrant {
  id: string;
  kind: 'always' | 'chat' | 'run';
  label: string;
  detail: string;
  tool?: string;
  chatId?: string;
}

export interface GrantState {
  allowedByChat: Record<string, string[]>;
  alwaysAllowed: string[];
  runGranted?: Record<string, true>;
}

export interface WorkPermitInput {
  allowedTools?: string[];
  alwaysAllowed?: string[];
  runGranted?: boolean;
  pendingCount?: number;
  writableRoots?: string[];
  killSwitchEngaged?: boolean;
  /** The build this permit is shown on. Elevated Windows actions are listed only on Windows. */
  platform?: string;
}

export interface WorkPermitSummary {
  lines: string[];
  allowedToolCount: number;
  pendingCount: number;
  writableRoots: string[];
  stopLabel: string;
  stopped: boolean;
}

/** Plain-words summary of what Agent mode may do right now, shown in the work permit bar (audit AG-021). Pure. */
export function describeWorkPermit(input: WorkPermitInput): WorkPermitSummary {
  const allowed = [...new Set([...(input.allowedTools ?? []), ...(input.alwaysAllowed ?? [])])].sort();
  const pendingCount = Math.max(0, input.pendingCount ?? 0);
  const roots = [...(input.writableRoots ?? [])];
  const stopped = input.killSwitchEngaged === true;
  const lines: string[] = [];
  if (stopped) lines.push('Stopped: all tool use is paused until you release the stop.');
  else if (pendingCount > 0) lines.push(`Waiting for your yes: ${pendingCount} step${pendingCount === 1 ? '' : 's'} will not run until you approve.`);
  else lines.push('Work permit active: risky steps ask first, and you can stop all work at any time.');
  if (allowed.length) lines.push(`Already allowed: ${clip(allowed.join(', '), 150)}.`);
  else lines.push('No saved tool permissions: every risky step asks first.');
  if (input.runGranted) lines.push('This coding chat may build, edit and run tests without asking again; sends and pushes still ask.');
  lines.push(roots.length
    ? `Writable roots for this project: ${clip(roots.join(', '), 160)}. Writes outside them are refused.`
    : 'Writable roots: not limited here; files stay in the workspace or the chosen work folder. Add roots below to restrict writes.');
  if (String(input.platform ?? '').toLowerCase() === 'windows') lines.push('Windows elevated actions: not allowed.');
  lines.push('Stop aborts running tool calls, the model reply and background tasks, and asks again before any new action.');
  return { lines, allowedToolCount: allowed.length, pendingCount, writableRoots: roots, stopLabel: stopped ? 'Release stop' : 'Stop all work', stopped };
}

/** Every saved yes, in plain words, with what it covers and how to take it back. Pure. */
export function describeSavedGrants(state: GrantState, chatTitles: Record<string, string> = {}): SavedGrant[] {
  const grants: SavedGrant[] = [];
  for (const tool of [...state.alwaysAllowed].sort()) {
    const explained = explainApproval({ tool, scope: 'always' });
    grants.push({ id: `always:${tool}`, kind: 'always', tool, label: `Always allow "${tool}"`, detail: `${explained.sideEffect} ${explained.scope} ${explained.duration}` });
  }
  for (const [chatId, tools] of Object.entries(state.allowedByChat).sort(([a], [b]) => a.localeCompare(b))) {
    const chatName = chatTitles[chatId] ?? chatId;
    for (const tool of [...tools].sort()) {
      const explained = explainApproval({ tool, scope: 'chat' });
      grants.push({ id: `chat:${chatId}:${tool}`, kind: 'chat', tool, chatId, label: `"${tool}" in ${chatName}`, detail: `${explained.sideEffect} ${explained.scope} ${explained.duration}` });
    }
  }
  for (const chatId of Object.keys(state.runGranted ?? {}).sort()) {
    const chatName = chatTitles[chatId] ?? chatId;
    grants.push({
      id: `run:${chatId}`, kind: 'run', chatId, label: `Coding run in ${chatName}`,
      detail: 'Lets the Coder build, edit files, run code, tests and commands in this chat without asking again. Sending, GitHub changes and token MCP servers still ask. Stays until you remove it in Work center or clear approvals.',
    });
  }
  return grants;
}

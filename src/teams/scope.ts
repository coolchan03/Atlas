/**
 * Scope rules for a team member: what it may reach and spend in one turn. Pure: the runner passes the results to the
 * model pipeline, and the legacy turn adapter and native pipeline check them before a tool runs.
 */
import { classifyTool, needsApproval } from '../services/tools/toolPolicy';
import { sharedPermission } from '../services/shared/permission';
import { useProjectStore } from '../stores/projectStore';
import { argsHash } from '../roles/roleReceipts';
import type { MemberScope, TeamMember } from './types';

export interface MemberBudget { maxSteps: number; maxSeconds: number }

export interface ScopedMember {
  /** Tools this member may be offered. Network tools are kept only with explicit approval. */
  tools: string[];
  /** Tools the member listed that its scope does not allow, with a plain reason. */
  refused: { tool: string; reason: string }[];
  /** Approved files. Undefined = no path restriction (older teams); an empty list = no files allowed. */
  files: string[] | undefined;
  network: boolean;
  /** Names only. Secret values are never handed to another member. */
  secrets: string[];
  budget: MemberBudget;
}

export const DEFAULT_MEMBER_BUDGET: MemberBudget = { maxSteps: 12, maxSeconds: 300 };

/** Tools whose arguments name a file or folder. */
const FILE_TOOLS = new Set(['read_file', 'write_file', 'list_files', 'manage_document', 'read_attached_document', 'read_spreadsheet', 'create_spreadsheet', 'edit_spreadsheet', 'search_code']);
const FILE_ARGS = ['path', 'file', 'file_path', 'source', 'target', 'folder', 'directory', 'path_filter'];

/** True when the tool risk class needs network permission from the member scope. */
const needsNetwork = (tool: string): boolean => {
  const risk = classifyTool(tool);
  return risk === 'network' || risk === 'send';
};

/** Work out the tools and limits for a member. `blockAll` turns every tool off (for example in a protected project). */
export function scopeForMember(member: TeamMember, options: { blockAll?: boolean } = {}): ScopedMember {
  const scope: MemberScope = member.scope ?? {};
  const budget: MemberBudget = {
    maxSteps: Math.max(1, Math.floor(scope.budget?.maxSteps ?? DEFAULT_MEMBER_BUDGET.maxSteps)),
    maxSeconds: Math.max(1, Math.floor(scope.budget?.maxSeconds ?? DEFAULT_MEMBER_BUDGET.maxSeconds)),
  };
  const network = scope.network === true;
  const refused: { tool: string; reason: string }[] = [];
  const tools: string[] = [];
  for (const tool of [...new Set(member.tools.map((t) => t.trim()).filter(Boolean))]) {
    if (options.blockAll) {
      refused.push({ tool, reason: 'This project is protected, so team member tools are off.' });
      continue;
    }
    if (needsNetwork(tool) && !network) {
      refused.push({ tool, reason: `Network access is not approved for ${member.name}. Set the member's scope to allow it first.` });
      continue;
    }
    tools.push(tool);
  }
  return {
    tools,
    refused,
    files: scope.files === undefined ? undefined : scope.files.map((f) => f.trim()).filter(Boolean),
    network,
    secrets: [...(scope.secrets ?? [])],
    budget,
  };
}

/** True when a path is one of the approved files or inside an approved folder. */
export function isApprovedPath(path: string, approved: string[] | undefined): boolean {
  if (approved === undefined) return true;
  const clean = path.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  return approved.some((raw) => {
    const allow = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    if (!allow) return false;
    return clean === allow || clean.startsWith(`${allow}/`);
  });
}

/** Every file path named in a tool call's arguments. */
export function filePathsInArgs(args: Record<string, unknown> | undefined): string[] {
  if (!args) return [];
  const out: string[] = [];
  for (const key of FILE_ARGS) {
    const value = args[key];
    if (typeof value === 'string' && value.trim()) out.push(value);
    if (Array.isArray(value)) value.forEach((v) => { if (typeof v === 'string' && v.trim()) out.push(v); });
  }
  return out;
}

export interface ScopeCallCheck { ok: boolean; reason?: string }

/** Checks one tool call against the member's scope. Returns the plain reason it is refused, or ok. */
export function checkScopedCall(member: TeamMember, scope: ScopedMember, call: { name: string; arguments?: Record<string, unknown> }): ScopeCallCheck {
  // One shared scope decision for every path (audit H24/H30); keep this member's plain refusal reason.
  const decision = sharedPermission({ tool: call.name, args: call.arguments, path: 'team', allowedTools: scope.tools });
  if (!decision.allowed) {
    const refused = scope.refused.find((r) => r.tool === call.name);
    return { ok: false, reason: refused ? refused.reason : `The "${call.name}" tool is not one of this member's tools, so it was not run.` };
  }
  if (call.name === 'search_code' && scope.files !== undefined) {
    const filter = typeof call.arguments?.path_filter === 'string' ? call.arguments.path_filter.trim() : '';
    if (!filter) return { ok: false, reason: 'This member may only search its approved files, so search_code needs path_filter inside an approved folder.' };
  }
  if (FILE_TOOLS.has(call.name) && scope.files !== undefined) {
    const bad = filePathsInArgs(call.arguments).find((path) => !isApprovedPath(path, scope.files));
    if (bad) return { ok: false, reason: `"${bad}" is not an approved file for this member, so the "${call.name}" tool was not run.` };
  }
  return { ok: true };
}

/** True when the team's project is locked or protected. Team member tools stay off there. */
export function isProtectedProject(projectId: string | undefined): boolean {
  if (!projectId) return false;
  try {
    const project = useProjectStore.getState().getProject(projectId) as { pinVerifier?: string; protectedBlob?: unknown } | undefined;
    return !!project && (!!project.pinVerifier || !!project.protectedBlob);
  } catch {
    return false;
  }
}

/** Tools a broad team member-tools toggle must never pre-approve: sends, finance, deletes and commands always ask a person. */
const SENSITIVE_TEAM_TOOL = /(^|_)(delete|remove|trash|destroy|drop|overwrite|pay|payment|purchase|transfer|bank|finance|financial|invoice|receipt|statement|tax|reconcile|email|send|post|comment|upload|publish|merge|pull|push|write|shell|ssh|exec|run|browse_click|browse_type|browse_key|autofill|submit|approve)($|_)/i;
const NEVER_AUTO_APPROVED = new Set(['manage_document', 'move_file', 'copy_file', 'create_folder']);

/** True when a team toggle may pre-approve this tool for its chat. Only reversible local writes qualify. */
export function isAutoApprovedTeamTool(name: string): boolean {
  if (NEVER_AUTO_APPROVED.has(name) || SENSITIVE_TEAM_TOOL.test(name)) return false;
  const risk = classifyTool(name);
  return needsApproval(risk) && risk === 'write';
}

/** Deduplicated safe tools a team toggle can pre-approve; sensitive tools keep asking the person. */
export function teamAutoApprovedTools(tools: readonly string[]): string[] {
  return [...new Set(tools)].filter(isAutoApprovedTeamTool);
}

/** A stable key for a tool call receipt inside one member turn. */
export function toolReceiptKey(prefix: string, callIndex: number, call: { name: string; args: unknown }): string {
  return `${prefix}:${callIndex}:${call.name}:${argsHash(call.args)}`;
}

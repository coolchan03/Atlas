/**
 * Scoped security permissions (audit H24): read, modify, send, execute, delete and finance are separate scopes.
 * Tool risk classes (src/services/tools/toolPolicy.ts) map onto these scopes so labels, approval prompts and agent
 * editors can say exactly what an action may do. Pure; the tool gate stays the enforcement point.
 */
import type { StatusTone } from './system';

export type PermissionScope = 'read' | 'modify' | 'send' | 'execute' | 'delete' | 'finance';

export interface PermissionScopeInfo {
  id: PermissionScope;
  label: string;
  description: string;
  /** True when an action in this scope can remove data or move money, so approval should say so clearly. */
  destructive: boolean;
  tone: StatusTone;
}

export const PERMISSION_SCOPES: Record<PermissionScope, PermissionScopeInfo> = {
  read: { id: 'read', label: 'Read', description: 'Read files, pages, messages and saved data.', destructive: false, tone: 'info' },
  modify: { id: 'modify', label: 'Modify', description: 'Change or create files and saved records.', destructive: false, tone: 'accent' },
  send: { id: 'send', label: 'Send', description: 'Send messages, submit forms or contact other people.', destructive: false, tone: 'warning' },
  execute: { id: 'execute', label: 'Execute', description: 'Run commands, code, tests and scripts.', destructive: false, tone: 'warning' },
  delete: { id: 'delete', label: 'Delete', description: 'Delete or overwrite existing data.', destructive: true, tone: 'error' },
  finance: { id: 'finance', label: 'Finance', description: 'Pay, buy, transfer money or change financial records.', destructive: true, tone: 'error' },
};

export type ToolRiskLike = 'read' | 'edit' | 'execute' | 'sensitive-read' | 'write' | 'network' | 'send';

const DELETE_WORD = /\b(delete|remove|erase|trash|drop|destroy|clear|wipe|revoke|cancel)\b/i;
const FINANCE_WORD = /\b(pay|payment|purchase|buy|checkout|order|refund|bank|transfer|invoice|billing|statement|tax|finance|financial|expense|reconcile|ledger)\b/i;
const SEND_WORD = /\b(send|email|reply|post|publish|share|message|submit|comment)\b/i;

const RISK_SCOPES: Record<ToolRiskLike, PermissionScope[]> = {
  read: ['read'],
  'sensitive-read': ['read'],
  network: ['read'],
  edit: ['modify'],
  write: ['modify'],
  execute: ['execute'],
  send: ['send', 'modify'],
};

/** Base scopes for a tool risk class. */
export const scopesForRisk = (risk: ToolRiskLike): PermissionScope[] => [...RISK_SCOPES[risk]];

/**
 * All scopes a named tool may touch. The risk class gives the base scope; the tool name adds delete, finance or
 * send when the action plainly means one of those, so a neutral label cannot hide a destructive or money action.
 */
export function scopesForTool(name: string, risk: ToolRiskLike = 'write'): PermissionScope[] {
  const scopes = new Set<PermissionScope>(scopesForRisk(risk));
  const label = name.replace(/[_-]+/g, ' ');
  if (DELETE_WORD.test(label)) { scopes.add('delete'); scopes.add('modify'); }
  if (FINANCE_WORD.test(label)) scopes.add('finance');
  if (SEND_WORD.test(label) && risk !== 'read' && risk !== 'sensitive-read' && risk !== 'network') scopes.add('send');
  return [...scopes];
}

/** True when the granted scopes include everything the needed scopes ask for. */
export const hasScopes = (granted: PermissionScope[], needed: PermissionScope[]): boolean =>
  needed.every((scope) => granted.includes(scope));

/** Short labels for an approval prompt, for example "Modify, Send". */
export const scopeSummary = (scopes: PermissionScope[]): string =>
  [...new Set(scopes)].map((scope) => PERMISSION_SCOPES[scope].label).join(', ');

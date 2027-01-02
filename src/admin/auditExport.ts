import type { SpaceActivity } from '../collaboration/types';
import { redactAuditText } from '../collaboration/redaction';
import type { AdminPolicy } from './types';
import { normalizeAdminPolicy } from './policy';

export interface AuditExportEntry {
  id: string;
  spaceId: string;
  actorId: string;
  action: string;
  at: number;
  details: string;
}

export interface AdminAuditExportData {
  version: 1;
  generatedAt: string;
  policy: AdminPolicy;
  entries: AuditExportEntry[];
  note: string;
}

function safeEntry(entry: SpaceActivity): AuditExportEntry {
  return {
    id: redactAuditText(String(entry.id ?? '')).slice(0, 200),
    spaceId: redactAuditText(String(entry.spaceId ?? '')).slice(0, 200),
    actorId: redactAuditText(String(entry.actorId ?? '')).slice(0, 200),
    action: redactAuditText(String(entry.action ?? '')).slice(0, 200),
    at: Number.isFinite(entry.at) ? entry.at : 0,
    details: redactAuditText(String(entry.details ?? '')).slice(0, 1000),
  };
}

/** Builds a printable/shareable admin audit export with secrets, emails, paths and long numbers removed. */
export function buildAdminAuditExport(entries: readonly SpaceActivity[], policyInput: AdminPolicy, now = Date.now()): string {
  const data: AdminAuditExportData = {
    version: 1,
    generatedAt: new Date(now).toISOString(),
    policy: normalizeAdminPolicy(policyInput),
    entries: entries.map(safeEntry),
    note: 'Redacted audit export. Invitation tokens and passwords are never included.',
  };
  return JSON.stringify(data, null, 2);
}

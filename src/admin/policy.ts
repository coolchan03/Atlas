import { isSpaceRole, roleRank } from '../collaboration/permissions';
import type { AdminPolicy, PolicyDecision, PolicyRequest } from './types';

export const EMPTY_ADMIN_POLICY: AdminPolicy = {
  version: 1,
  offlineOnly: false,
  allowedConnectors: [],
  blockedConnectors: [],
  allowedModels: [],
  blockedModels: [],
  allowedTools: [],
  blockedTools: [],
  allowedChannels: [],
  blockedChannels: [],
  retentionDays: null,
  requireApprovalForExternalSend: false,
  sharedSpaces: { allowGuestInvites: true, maxInviteRole: 'editor' },
};

const cleanList = (items: unknown): string[] => Array.isArray(items)
  ? Array.from(new Set(items.map((item) => String(item).trim().toLowerCase()).filter(Boolean))).slice(0, 500)
  : [];

/** Returns a safe policy bundle, dropping unknown fields and normalizing lists. */
export function normalizeAdminPolicy(input: Partial<AdminPolicy> | null | undefined): AdminPolicy {
  const raw = input ?? {};
  const retention = raw.retentionDays;
  const spaces = (raw.sharedSpaces && typeof raw.sharedSpaces === 'object' ? raw.sharedSpaces : {}) as Partial<AdminPolicy['sharedSpaces']>;
  const validRetention = retention === null || retention === undefined ? null : Number.isFinite(retention) && retention >= 1 ? Math.floor(retention) : 30;
  return {
    version: 1,
    offlineOnly: raw.offlineOnly === true,
    allowedConnectors: cleanList(raw.allowedConnectors),
    blockedConnectors: cleanList(raw.blockedConnectors),
    allowedModels: cleanList(raw.allowedModels),
    blockedModels: cleanList(raw.blockedModels),
    allowedTools: cleanList(raw.allowedTools),
    blockedTools: cleanList(raw.blockedTools),
    allowedChannels: cleanList(raw.allowedChannels),
    blockedChannels: cleanList(raw.blockedChannels),
    retentionDays: validRetention,
    requireApprovalForExternalSend: raw.requireApprovalForExternalSend === true,
    sharedSpaces: {
      allowGuestInvites: spaces.allowGuestInvites !== false,
      maxInviteRole: isSpaceRole(spaces.maxInviteRole) && spaces.maxInviteRole !== 'owner' ? spaces.maxInviteRole : 'editor',
    },
  };
}

function policyForRequest(policy: AdminPolicy, request: PolicyRequest): { allowed?: string[]; blocked?: string[] } {
  switch (request.kind) {
    case 'connector': return { allowed: policy.allowedConnectors, blocked: policy.blockedConnectors };
    case 'model': return { allowed: policy.allowedModels, blocked: policy.blockedModels };
    case 'tool': return { allowed: policy.allowedTools, blocked: policy.blockedTools };
    case 'channel': return { allowed: policy.allowedChannels, blocked: policy.blockedChannels };
    case 'externalSend': return { allowed: policy.allowedChannels, blocked: policy.blockedChannels };
    default: return {};
  }
}

function evaluateInvite(policy: AdminPolicy, request: Extract<PolicyRequest, { kind: 'invite' }>): PolicyDecision {
  if (request.guest && !policy.sharedSpaces.allowGuestInvites) {
    return { allowed: false, requiresApproval: false, code: 'guest-invites-blocked', reason: 'Guest invitations are blocked by policy.' };
  }
  if (roleRank(request.invitedRole) > roleRank(policy.sharedSpaces.maxInviteRole)) {
    return { allowed: false, requiresApproval: false, code: 'role-not-allowed', reason: `Policy allows invitations up to ${policy.sharedSpaces.maxInviteRole}.` };
  }
  return { allowed: true, requiresApproval: false, code: 'allowed', reason: 'Invitation is allowed by policy.' };
}

function evaluateRetention(policy: AdminPolicy, request: Extract<PolicyRequest, { kind: 'retention' }>): PolicyDecision {
  if (policy.retentionDays === null) return { allowed: true, requiresApproval: false, code: 'retention-kept', reason: 'No automatic retention limit is set.' };
  if (request.ageDays > policy.retentionDays) {
    return { allowed: false, requiresApproval: false, code: 'retention-expired', reason: `Items older than ${policy.retentionDays} days should be removed.` };
  }
  return { allowed: true, requiresApproval: false, code: 'retention-kept', reason: `The item is within the ${policy.retentionDays}-day retention limit.` };
}

function listDenied(lists: { allowed?: string[]; blocked?: string[] }, request: PolicyRequest): PolicyDecision | null {
  const rawId = 'id' in request ? request.id : undefined;
  const target = typeof rawId === 'string' ? rawId.trim().toLowerCase() : '';
  if (!target) {
    // Fail closed: an allow/block list cannot be checked without an id, so do not let a missing id bypass it.
    if (lists.allowed && lists.allowed.length > 0) {
      return { allowed: false, requiresApproval: false, code: 'not-allowlisted', reason: 'This request has no id, so it cannot match the allowed list.' };
    }
    if (lists.blocked && lists.blocked.length > 0) {
      return { allowed: false, requiresApproval: false, code: 'blocked-list', reason: 'This request has no id, so it cannot be checked against the blocked list.' };
    }
    return null;
  }
  if (lists.blocked?.includes(target)) {
    return { allowed: false, requiresApproval: false, code: 'blocked-list', reason: `${rawId} is blocked by policy.` };
  }
  if (lists.allowed && lists.allowed.length > 0 && !lists.allowed.includes(target)) {
    return { allowed: false, requiresApproval: false, code: 'not-allowlisted', reason: `${rawId} is not on the allowed list.` };
  }
  return null;
}

function isExternalSend(request: PolicyRequest): boolean {
  return request.kind === 'externalSend' || ((request.kind === 'tool' || request.kind === 'channel') && request.externalSend === true);
}

/** Decides whether a connector, model, tool, channel, external send, invitation or retention action is allowed. */
export function evaluatePolicy(policyInput: AdminPolicy, request: PolicyRequest): PolicyDecision {
  const policy = normalizeAdminPolicy(policyInput);
  if (request.kind === 'invite') return evaluateInvite(policy, request);
  if (request.kind === 'retention') return evaluateRetention(policy, request);
  if (request.requiresNetwork && policy.offlineOnly) {
    return { allowed: false, requiresApproval: false, code: 'offline-blocked', reason: 'Offline-only mode is on, so network requests are blocked.' };
  }
  const denied = listDenied(policyForRequest(policy, request), request);
  if (denied) return denied;
  // Only an explicit boolean true counts as approval; list, offline and role checks above cannot be bypassed by it.
  const approved = isExternalSend(request) && 'approved' in request && request.approved === true;
  if (isExternalSend(request) && policy.requireApprovalForExternalSend && !approved) {
    return { allowed: false, requiresApproval: true, code: 'approval-required', reason: 'External sends need approval before they run.' };
  }
  return { allowed: true, requiresApproval: false, code: 'allowed', reason: 'Allowed by policy.' };
}

/** Members and roles are managed inside each shared space; this helper describes the allowed roles for invitations. */
export function allowedInviteRoles(policyInput: AdminPolicy): string[] {
  const max = roleRank(normalizeAdminPolicy(policyInput).sharedSpaces.maxInviteRole);
  return ['viewer', 'commenter', 'editor', 'admin'].filter((role) => roleRank(role as Parameters<typeof roleRank>[0]) <= max && role !== 'owner');
}

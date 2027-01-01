import type { SpaceRole } from '../collaboration/types';

/** One admin policy bundle. Empty allow lists mean "no extra allow-list restriction". */
export interface AdminPolicy {
  version: 1;
  offlineOnly: boolean;
  allowedConnectors: string[];
  blockedConnectors: string[];
  allowedModels: string[];
  blockedModels: string[];
  allowedTools: string[];
  blockedTools: string[];
  allowedChannels: string[];
  blockedChannels: string[];
  retentionDays: number | null;
  requireApprovalForExternalSend: boolean;
  sharedSpaces: {
    allowGuestInvites: boolean;
    maxInviteRole: SpaceRole;
  };
}

export type PolicyRequest =
  | { kind: 'connector'; id: string; requiresNetwork?: boolean }
  | { kind: 'model'; id: string; requiresNetwork?: boolean }
  | { kind: 'tool'; id: string; requiresNetwork?: boolean; externalSend?: boolean; approved?: boolean }
  | { kind: 'channel'; id: string; requiresNetwork?: boolean; externalSend?: boolean; approved?: boolean }
  | { kind: 'externalSend'; id?: string; requiresNetwork?: boolean; approved?: boolean }
  | { kind: 'invite'; invitedRole: SpaceRole; guest?: boolean }
  | { kind: 'retention'; ageDays: number };

export type PolicyCode =
  | 'allowed' | 'offline-blocked' | 'blocked-list' | 'not-allowlisted' | 'approval-required'
  | 'role-not-allowed' | 'guest-invites-blocked' | 'retention-expired' | 'retention-kept';

export interface PolicyDecision {
  allowed: boolean;
  requiresApproval: boolean;
  code: PolicyCode;
  reason: string;
}

export type IdentityState = 'not-configured' | 'adapter-ready';

export interface DirectoryUser {
  id: string;
  email?: string;
  displayName?: string;
  active?: boolean;
  groups?: string[];
}

export interface DirectoryGroup {
  id: string;
  name: string;
  members?: string[];
}

/** Future SSO/SCIM directory adapter contract. No live provider is claimed until an adapter is connected. */
export interface DirectoryAdapter {
  id: string;
  listUsers(): Promise<DirectoryUser[]>;
  listGroups?(): Promise<DirectoryGroup[]>;
  provisionUser?(user: DirectoryUser): Promise<void>;
  deprovisionUser?(userId: string): Promise<void>;
}

export interface IdentityStatusSummary {
  sso: IdentityState;
  scim: IdentityState;
  adapterId: string | null;
  messages: { sso: string; scim: string };
}

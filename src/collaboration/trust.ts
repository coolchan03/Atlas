import type { AdminPolicy, IdentityStatusSummary } from '../admin/types';
import { normalizeAdminPolicy } from '../admin/policy';
import { getIdentityStatus } from '../admin/identity';
import { SPACE_ROLES, allowedActions } from './permissions';

export type TrustPlatform = 'android' | 'windows' | 'web';
export const TRUST_PLATFORMS: readonly TrustPlatform[] = ['android', 'windows', 'web'];
export type EvidenceState = 'not-run' | 'passed' | 'failed';

export interface EvidenceSummary {
  platform: TrustPlatform;
  state: EvidenceState;
  version: string | null;
  deviceRuns: number;
  deviceTests: string;
  note: string;
}

export interface ReleaseReadiness {
  platforms: Record<TrustPlatform, EvidenceSummary>;
  allPassed: boolean;
  note: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Read-only view of release evidence. It never writes files and never turns missing data into a pass.
 * Only an explicit deviceTests "pass" with at least one matching real device run counts as passed.
 */
export function summarizePlatformEvidence(platform: TrustPlatform, raw: unknown): EvidenceSummary {
  if (raw === undefined || raw === null) {
    return { platform, state: 'not-run', version: null, deviceRuns: 0, deviceTests: 'not-run', note: 'Not run: no device evidence is connected.' };
  }
  if (!isRecord(raw)) {
    return { platform, state: 'not-run', version: null, deviceRuns: 0, deviceTests: 'not-run', note: 'Not run: the evidence record has an unexpected shape.' };
  }
  const version = typeof raw.version === 'string' && raw.version.trim() ? raw.version.trim() : null;
  const tested = Array.isArray(raw.testedDevices) ? raw.testedDevices.filter(isRecord) : [];
  const platformRuns = tested.filter((run) => typeof run.platform === 'string' && run.platform.toLowerCase() === platform);
  const matchingPasses = platformRuns.filter((run) => run.result === 'pass' && typeof run.device === 'string' && run.device.trim().length > 0);
  const anyFailure = platformRuns.some((run) => run.result === 'fail');
  const checks = isRecord(raw.checks) ? raw.checks : {};
  const deviceTests = typeof checks.deviceTests === 'string' ? checks.deviceTests : 'not-run';
  if (deviceTests === 'pass' && matchingPasses.length > 0 && version !== null) {
    return { platform, state: 'passed', version, deviceRuns: matchingPasses.length, deviceTests, note: `Recorded device pass for ${version}.` };
  }
  if (deviceTests === 'fail' || anyFailure) {
    return { platform, state: 'failed', version, deviceRuns: platformRuns.length, deviceTests, note: 'A device run failed. The stable gate stays closed until it passes.' };
  }
  return { platform, state: 'not-run', version, deviceRuns: platformRuns.length, deviceTests, note: 'Not run: the stable gate stays closed until a real device pass is recorded.' };
}

export function releaseReadinessSummary(evidence?: Partial<Record<TrustPlatform, unknown>>): ReleaseReadiness {
  const platforms = {} as Record<TrustPlatform, EvidenceSummary>;
  for (const platform of TRUST_PLATFORMS) platforms[platform] = summarizePlatformEvidence(platform, evidence?.[platform]);
  const everyPlatformPassed = TRUST_PLATFORMS.every((platform) => platforms[platform].state === 'passed');
  const versions = new Set(TRUST_PLATFORMS.map((platform) => platforms[platform].version).filter((value): value is string => value !== null));
  const sameVersion = versions.size === 1;
  const allPassed = everyPlatformPassed && sameVersion;
  let note: string;
  if (allPassed) note = 'Device evidence is recorded for every platform. A real publish still needs a completed workflow.';
  else if (everyPlatformPassed && !sameVersion) note = 'Stable release is not ready. Device evidence for the platforms is from different versions or has no version.';
  else note = 'Stable release is not ready. Real device evidence is still missing or failed for at least one platform.';
  return { platforms, allPassed, note };
}

/** Plain role and permission lines for the Trust center. */
export function permissionSummaryLines(): string[] {
  return SPACE_ROLES.map((role) => `${role}: ${allowedActions(role).join(', ')}`);
}

/** Plain data-handling statements; they describe local-first defaults, not a claim about third-party tools. */
export function dataHandlingLines(policyInput?: AdminPolicy): string[] {
  const policy = normalizeAdminPolicy(policyInput);
  return [
    'Chats, files and backups stay on this device unless you connect a server, channel, MCP tool or shared-space sync endpoint.',
    'Protected chats use their own PIN and encrypted storage. Private chats are temporary.',
    'Invitation tokens are shown once; exports and audit logs store only redacted activity.',
    policy.offlineOnly ? 'Offline-only mode is on. Network features are blocked by policy.' : 'Offline-only mode is off. Network features follow the other policy rules.',
  ];
}

/** Policy status lines shared by the trust center and shared-space panel. */
export function policyStatusLines(policyInput?: AdminPolicy): string[] {
  const policy = normalizeAdminPolicy(policyInput);
  const lists = [
    policy.allowedConnectors.length ? `Allowed connectors: ${policy.allowedConnectors.join(', ')}` : '',
    policy.blockedConnectors.length ? `Blocked connectors: ${policy.blockedConnectors.join(', ')}` : '',
    policy.blockedChannels.length ? `Blocked channels: ${policy.blockedChannels.join(', ')}` : '',
    policy.blockedTools.length ? `Blocked tools: ${policy.blockedTools.join(', ')}` : '',
  ].filter(Boolean);
  const retention = policy.retentionDays === null ? 'not set' : `${policy.retentionDays} days`;
  const guest = policy.sharedSpaces.allowGuestInvites ? '' : '; guest invites blocked';
  return [
    `Offline-only: ${policy.offlineOnly ? 'on' : 'off'}`,
    `External sends need approval: ${policy.requireApprovalForExternalSend ? 'yes' : 'no'}`,
    `Retention: ${retention}`,
    `Invitation limit: up to ${policy.sharedSpaces.maxInviteRole}${guest}`,
    ...lists,
  ];
}

/** Honest identity state with no network calls. */
export function trustIdentityStatus(config?: Parameters<typeof getIdentityStatus>[0]): IdentityStatusSummary {
  return getIdentityStatus(config);
}

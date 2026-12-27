/**
 * Honest labels and filters for the integration directory (audit NBUG-14). Every listing says how it signs in,
 * where its terms are, its limits and latency, what data leaves the device and which builds can use it.
 * Unsupported or unavailable listings are hidden instead of shown as dead settings.
 */
import type { BuildTarget } from '../platform/featureSupport';

export const INTEGRATION_AUTH_LABELS = ['No account needed', 'Free key', 'OAuth', 'Paid key', 'Local app'] as const;
export type IntegrationAuthLabel = typeof INTEGRATION_AUTH_LABELS[number];
export type IntegrationCredentialKind = 'none' | 'oauth' | 'stored-key' | 'github-token';
export type IntegrationAvailability = 'available' | 'unavailable';

export interface IntegrationDescriptor {
  /** One or more labels from INTEGRATION_AUTH_LABELS. */
  authLabels: readonly IntegrationAuthLabel[];
  /** Where the provider's terms can be read. */
  terms: string;
  /** Usage limit or price note. Never a made-up number. */
  quota: string;
  /** Expected response speed. */
  latency: string;
  /** Whether this listing works now in this app. Unavailable entries are hidden. */
  availability: IntegrationAvailability;
  /** What the provider receives when you approve a call. */
  dataSensitivity: string;
  /** Builds that can connect to this integration. */
  platforms: readonly BuildTarget[];
  /** How the credential is kept. Secure references only. */
  credential: IntegrationCredentialKind;
}

export const ALL_PLATFORMS: readonly BuildTarget[] = ['android', 'web', 'windows'];

/** Defaults for a public hosted web server. Entries override what is known about them. */
export const PUBLIC_WEB_DEFAULTS: IntegrationDescriptor = {
  authLabels: ['No account needed'],
  terms: 'Check the provider site for its current terms.',
  quota: 'Limits are set by the provider.',
  latency: 'Depends on the internet and the provider.',
  availability: 'available',
  dataSensitivity: 'Sends the questions and inputs you approve to this provider.',
  platforms: ALL_PLATFORMS,
  credential: 'none',
};

export function integrationIsAvailable(entry: Pick<IntegrationDescriptor, 'availability' | 'platforms'>, target: BuildTarget): boolean {
  return entry.availability === 'available' && entry.platforms.includes(target);
}

/** Groups with unsupported, unavailable or wrong-platform entries removed. Empty groups are left out. */
export function visibleDirectoryGroups<E extends Pick<IntegrationDescriptor, 'availability' | 'platforms'>>(
  groups: readonly { id: string; label: string; entries: readonly E[] }[], target: BuildTarget,
): Array<{ id: string; label: string; entries: E[] }> {
  return groups
    .map((group) => ({ id: group.id, label: group.label, entries: group.entries.filter((entry) => integrationIsAvailable(entry, target)) }))
    .filter((group) => group.entries.length > 0);
}

/** The plain facts shown under a directory listing. */
export function integrationFactLines(entry: IntegrationDescriptor): string[] {
  return [
    `Sign-in: ${entry.authLabels.join(', ')}`,
    `Terms: ${entry.terms}`,
    `Limits: ${entry.quota}`,
    `Speed: ${entry.latency}`,
    `Data sent: ${entry.dataSensitivity}`,
  ];
}

/** Plain explanation of how the credential is stored. Never includes a token. */
export function credentialDescription(entry: Pick<IntegrationDescriptor, 'credential'>): string {
  if (entry.credential === 'github-token') return 'Uses the GitHub token saved in secure storage only after you allow it on the server card.';
  if (entry.credential === 'oauth') return 'Signs in with browser OAuth. The sign-in stays on this device.';
  if (entry.credential === 'stored-key') return 'The key is kept in secure storage on this device.';
  return 'No credential is needed or stored.';
}

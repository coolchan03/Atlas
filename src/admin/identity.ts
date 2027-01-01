import type { IdentityStatusSummary, DirectoryAdapter } from './types';

/**
 * Reports the honest SSO/SCIM state. No provider is connected by default, so both stay not-configured.
 * An adapter can be supplied later; even then it is only "adapter-ready" until a live connection is verified.
 */
export function getIdentityStatus(config?: { ssoConfigured?: boolean; scimConfigured?: boolean; directoryAdapter?: DirectoryAdapter }): IdentityStatusSummary {
  const rawId = config?.directoryAdapter?.id;
  const adapterId = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : null;
  const ssoReady = adapterId !== null && config?.ssoConfigured === true;
  const scimReady = adapterId !== null && config?.scimConfigured === true;
  return {
    sso: ssoReady ? 'adapter-ready' : 'not-configured',
    scim: scimReady ? 'adapter-ready' : 'not-configured',
    adapterId,
    messages: {
      sso: ssoReady ? `SSO adapter ready: ${adapterId}. No live sign-in has been verified yet.` : 'SSO is not configured. Atlas uses local members and roles.',
      scim: scimReady ? `SCIM adapter ready: ${adapterId}. No live directory sync has been verified yet.` : 'SCIM is not configured. Members are managed locally in shared spaces.',
    },
  };
}

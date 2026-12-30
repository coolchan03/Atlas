import { currentTarget } from './featureSupport';

/** Where the person turns a refused permission back on, in this version's own words. */
export function permissionHelp(what: 'location' | 'camera'): string {
  const target = currentTarget();
  if (target === 'windows') return `Turn ${what} access on in Windows Settings, under Privacy and security.`;
  if (target === 'web') return `Allow ${what} access for this site in your browser.`;
  return 'Allow it in Android Settings > Apps > Atlantis > Permissions.';
}

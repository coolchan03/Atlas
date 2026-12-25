/** Deep link helpers for the Sync conflicts section inside Storage. */
export const SYNC_CONFLICTS_SECTION = 'conflicts';

export const syncConflictsParams = (): { section: typeof SYNC_CONFLICTS_SECTION } => ({
  section: SYNC_CONFLICTS_SECTION,
});

/** True when a route's params ask Storage to open the Sync conflicts section. */
export function isSyncConflictsTarget(params: unknown): boolean {
  if (!params || typeof params !== 'object') return false;
  return (params as { section?: unknown }).section === SYNC_CONFLICTS_SECTION;
}

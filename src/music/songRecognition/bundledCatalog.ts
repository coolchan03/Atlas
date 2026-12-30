/**
 * Bundled CC0 offline song catalog and default catalog loader. The app ships fingerprints only (no
 * audio) for five short CC0 1.0 recordings. An installed catalog package takes priority; when none
 * is installed, the bundled catalog is verified again at runtime and used if its digest, license and
 * fingerprints are valid. A damaged bundle fails closed as null.
 */
import { loadInstalledCatalog, validateCatalogManifest } from './catalog';
import type { CatalogManifest } from './types';

// Kept as a runtime require: the bundled JSON holds ~80,000 landmarks, and a static JSON import makes
// TypeScript infer a huge literal type from it. Validation treats the value as unknown anyway.
const rawCatalog: unknown = require('./bundledCatalogData.json');

/** Catalog id of the five-track CC0 sample bundled with the app. */
export const BUNDLED_CATALOG_ID = 'atlas-cc0-catalog-v1';

/** True when the loaded catalog is the bundled five-track sample rather than an installed catalog. */
export function isBundledSampleCatalog(catalog: Pick<CatalogManifest, 'catalogId'> | null | undefined): boolean {
  return !!catalog && catalog.catalogId === BUNDLED_CATALOG_ID;
}

let cachedBundled: CatalogManifest | null | undefined;

/** Validates and returns the bundled CC0 catalog once; null when the bundle is missing or invalid. */
export function loadBundledCatalog(): CatalogManifest | null {
  if (cachedBundled === undefined) {
    const result = validateCatalogManifest(rawCatalog);
    cachedBundled = result.ok && result.manifest ? result.manifest : null;
  }
  return cachedBundled;
}

/** Uses an installed catalog when present, otherwise the verified CC0 catalog bundled with the app. */
export async function loadDefaultCatalog(): Promise<CatalogManifest | null> {
  const installed = await loadInstalledCatalog();
  return installed ?? loadBundledCatalog();
}

/**
 * Reads the stored records that backup and restore depend on. A damaged record throws a plain message that names what is
 * damaged, never a raw SyntaxError or "cannot read property of undefined". Callers stop before they change anything.
 */

export { parseRecord, collectionOf } from '../utils/parseRecord';
import { collectionOf } from '../utils/parseRecord';

/** The ids of the projects in a stored project record. Throws a plain message when the record is damaged. */
export function projectIdsFrom(raw: string): string[] {
  return collectionOf(raw, 'projects', 'Project storage').map((p: { id?: unknown }) => String(p?.id));
}

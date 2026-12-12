/**
 * Reads the stored records that backup and restore depend on. A damaged record throws a plain message that names what is
 * damaged, never a raw SyntaxError or "cannot read property of undefined". Callers stop before they change anything.
 */

/** Parses one JSON record. `what` names it for the message, for example "Project storage". */
export function parseRecord(raw: string, what: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${what} is damaged (not valid JSON). Nothing was changed.`);
  }
}

/** The list stored under state[collection] of a record, or a plain error when the record has no such list. */
export function collectionOf(raw: string, collection: 'conversations' | 'projects', what: string): any[] {
  const list = parseRecord(raw, what)?.state?.[collection];
  if (!Array.isArray(list)) throw new Error(`${what} has no ${collection} list. Nothing was changed.`);
  return list;
}

/** The ids of the projects in a stored project record. Throws a plain message when the record is damaged. */
export function projectIdsFrom(raw: string): string[] {
  return collectionOf(raw, 'projects', 'Project storage').map((p: { id?: unknown }) => String(p?.id));
}

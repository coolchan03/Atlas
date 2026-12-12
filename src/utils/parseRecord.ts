/**
 * Parses one stored or received JSON record. A damaged record throws a plain message that names what is damaged,
 * never a raw SyntaxError. Callers that already catch the error keep their behaviour.
 */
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

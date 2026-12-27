/** Reads the JSON object from a model reply. Shared by the team loops and the parallel workstreams. */
export class TeamReplyError extends Error {}

export function parseJsonObject(text: string): Record<string, unknown> {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new TeamReplyError('A reply had no JSON object.');
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TeamReplyError('A reply was not a JSON object.');
    return parsed as Record<string, unknown>;
  } catch (e) {
    if (e instanceof TeamReplyError) throw e;
    throw new TeamReplyError('A reply was not valid JSON.');
  }
}

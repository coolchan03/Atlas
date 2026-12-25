/**
 * Visible diff text for document edits (audit C09). Each edit is shown as the removed text and the added text,
 * capped in number and length so a reply stays readable. The original file is never changed, so deleting the
 * edited copy is a complete rollback.
 */

const clip = (text: string, max = 120): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

export interface DocumentChangeLine {
  oldText?: string;
  newText?: string;
  added?: string;
  cell?: string;
  value?: unknown;
}

/** Turns structured changes into `- old` / `+ new` lines for the reply. */
export function changeLines(changes: DocumentChangeLine[]): string[] {
  const lines: string[] = [];
  for (const change of changes) {
    if (change.cell) lines.push(`~ ${change.cell} = ${clip(JSON.stringify(change.value ?? ''), 80)}`);
    else if (change.added !== undefined) lines.push(`+ ${clip(change.added)}`);
    else if (change.oldText !== undefined || change.newText !== undefined) {
      if (change.oldText) lines.push(`- ${clip(change.oldText)}`);
      lines.push(`+ ${clip(change.newText ?? '')}`);
    }
  }
  return lines;
}

/** The visible diff block appended to an edit reply. Empty when there is nothing to show. */
export function visibleEditDiff(changes: DocumentChangeLine[], limit = 12): string {
  const lines = changeLines(changes);
  if (!lines.length) return '';
  const shown = lines.slice(0, limit);
  if (lines.length > limit) shown.push(`…and ${lines.length - limit} more change(s).`);
  return ['Changes:', ...shown].join('\n');
}

/** True when the diff has at least one line that is not a no-op replacement of the same text. */
export function hasRealChange(changes: DocumentChangeLine[]): boolean {
  return changes.some((change) => change.cell !== undefined || change.added !== undefined || (change.oldText ?? '') !== (change.newText ?? ''));
}

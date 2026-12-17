import { confirm } from '../atlasTools/deviceTools';

const bounded = (value: string, limit: number): string => value.length > limit ? `${value.slice(0, limit)}…` : value;

/** Show the model's proposed changes before any Office/PDF edit writes an output copy. */
export function editedCopyReviewMessage(path: string, changes: string[]): string {
  const visible = changes.slice(0, 12).map((change, index) => `${index + 1}. ${bounded(change, 360)}`);
  if (changes.length > visible.length) visible.push(`…and ${changes.length - visible.length} more changes`);
  const preview = visible.join('\n');
  return bounded(`${path}\n\nThe original will stay unchanged. Atlantis will save a separate edited copy.\n\nProposed changes:\n${preview || '(no changes)'}`, 5000);
}

export function confirmEditedCopy(format: string, path: string, changes: string[]): Promise<boolean> {
  return confirm(`Review ${format} changes?`, editedCopyReviewMessage(path, changes), 'Save edited copy');
}

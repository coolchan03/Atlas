/**
 * Plain words for live model output, so a person can tell that text is still arriving or that the model has gone quiet.
 * Pure: the caller passes character counts and shows the line.
 */
export function formatCount(count: number): string {
  return String(Math.max(0, Math.round(count))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** One line for the model's current activity: thinking, waiting, or writing a number of characters. */
export function formatStreamActivity(contentChars: number, reasoningChars: number): string {
  if (contentChars <= 0 && reasoningChars > 0) return `Thinking · ${formatCount(reasoningChars)} characters`;
  if (contentChars <= 0) return 'Waiting for the first words';
  return `Writing · ${formatCount(contentChars)} characters`;
}

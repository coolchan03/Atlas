/** Age is a review reminder, never a declaration that historical evidence is false. */
export const REVIEW_WINDOWS = [0, 30, 90, 365] as const;
export type ReviewWindow = typeof REVIEW_WINDOWS[number];

export function reviewWindow(value: unknown): ReviewWindow {
  return REVIEW_WINDOWS.find(days => days === value) ?? 0;
}

export function reviewIsDue(updatedAt: string | undefined, days: ReviewWindow, now = Date.now()): boolean {
  if (!days) return false;
  const reviewed = Date.parse(updatedAt ?? '');
  return !Number.isFinite(reviewed) || reviewed > now || now - reviewed >= days * 86400000;
}

export function freshnessLabel(updatedAt: string | undefined, days: ReviewWindow, now = Date.now()): string {
  if (!days) return '';
  if (!reviewIsDue(updatedAt, days, now)) return '';
  return updatedAt && Number.isFinite(Date.parse(updatedAt)) ? 'Review date is overdue' : 'Review date is unavailable';
}

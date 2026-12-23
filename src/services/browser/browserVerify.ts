/**
 * Turns what the page reported after an action into a truthful result: verified, failed or inconclusive.
 * A click or dispatched input is not proof that the task worked. Pure: no WebView, no store.
 */

export interface ActionObserved {
  urlChanged?: boolean;
  url?: string;
  titleChanged?: boolean;
  textChanged?: boolean;
  domChanged?: boolean;
  alerts?: string[];
  invalid?: string[];
  value?: string;
  valueMatches?: boolean;
  sent?: boolean;
  checked?: boolean;
  wasChecked?: boolean;
  checkedChanged?: boolean;
  expanded?: string;
  wasExpanded?: string | null;
  expandedChanged?: boolean;
  selected?: string;
  scrollChanged?: boolean;
  navigated?: boolean;
}

export type VerifyStatus = 'legacy' | 'verified' | 'inconclusive' | 'failed';

export interface VerifyOutcome {
  status: VerifyStatus;
  detail: string;
}

const ERROR_WORDS = /\b(error|invalid|required|failed|failure|could not|couldn't|cannot|can't|try again|incorrect|not saved|unable|denied|missing)\b/i;

function errorMessage(observed: ActionObserved): string | null {
  const invalid = (observed.invalid ?? []).filter(Boolean);
  if (invalid.length > 0) return `the page says: ${invalid[0]}`;
  const alerts = (observed.alerts ?? []).filter(Boolean);
  const bad = alerts.find((text) => ERROR_WORDS.test(text));
  return bad ? `the page says: "${bad}"` : null;
}

function navigationDetail(observed: ActionObserved): string | null {
  if (observed.navigated || observed.urlChanged) return `The page went to ${observed.url || 'a new page'}.`;
  return null;
}

/** Checks whether a click changed the page, opened something, or showed an error. */
export function verifyClick(observed: ActionObserved | undefined, navigated = false): VerifyOutcome {
  if (!observed && !navigated) return { status: 'legacy', detail: '' };
  const data = observed ?? { navigated: true };
  const error = errorMessage(data);
  if (error) return { status: 'failed', detail: error };
  const moved = navigationDetail(data);
  if (moved) return { status: 'verified', detail: moved };
  const alerts = (data.alerts ?? []).filter(Boolean);
  if (alerts.length > 0) return { status: 'verified', detail: `The page showed: "${alerts[0]}".` };
  if (data.wasChecked !== undefined && data.checkedChanged) return { status: 'verified', detail: `The control is now ${data.checked ? 'checked' : 'unchecked'}.` };
  if (data.expandedChanged) return { status: 'verified', detail: `The control is now ${data.expanded === 'true' ? 'open' : 'closed'}.` };
  if (data.selected !== undefined) return { status: 'verified', detail: `The tab is now selected.` };
  if (data.domChanged || data.textChanged || data.titleChanged) return { status: 'verified', detail: 'The page changed.' };
  return { status: 'inconclusive', detail: 'The page did not change.' };
}

export interface TypedCheck {
  submit: boolean;
  text: string;
}

function typedValueFailed(observed: ActionObserved, text: string): boolean {
  if (observed.valueMatches === false) return true;
  if (observed.valueMatches === undefined && observed.value !== undefined) {
    return observed.value.replace(/\s+/g, ' ').trim() !== text.replace(/\s+/g, ' ').trim();
  }
  return false;
}

/** Checks whether typing reached the field (and, for a submit, whether the form actually went through). */
export function verifyTyped(observed: ActionObserved | undefined, check: TypedCheck): VerifyOutcome {
  if (!observed) return { status: 'legacy', detail: '' };
  const error = errorMessage(observed);
  if (error) return { status: 'failed', detail: error };
  if (!check.submit) {
    if (typedValueFailed(observed, check.text)) return { status: 'failed', detail: 'The field does not hold the text.' };
    return { status: 'verified', detail: 'The field holds the text.' };
  }
  const moved = navigationDetail(observed);
  if (moved) return { status: 'verified', detail: `The form was sent. ${moved}` };
  const alerts = (observed.alerts ?? []).filter(Boolean);
  if (alerts.length > 0) return { status: 'verified', detail: `The page showed: "${alerts[0]}".` };
  if (observed.domChanged || observed.textChanged || observed.titleChanged) {
    return { status: 'inconclusive', detail: 'The page changed, but no clear success message appeared.' };
  }
  return { status: 'inconclusive', detail: 'The page did not change, so the form may not have been sent.' };
}

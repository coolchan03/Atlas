/**
 * Human handoffs for sensitive browser screens: passwords, verification codes, CAPTCHAs, file uploads and payment
 * cards. The browser never guesses or bypasses these. It stops, records a visible handoff state, and waits for the
 * person to act and resume. The store is the visible state the Browser screen can show.
 */
import { create } from 'zustand';

export type HandoffKind = 'password' | 'mfa' | 'captcha' | 'upload' | 'payment' | 'takeover';

export interface HandoffRequest {
  kind: HandoffKind;
  message: string;
  /** True when no click, typing or key should run until the person resumes. */
  blocking: boolean;
}

export interface HandoffSnapshot {
  active: boolean;
  kind: HandoffKind | null;
  message: string;
  blocking: boolean;
  url: string;
}

export interface HandoffElement {
  kind: string;
  label: string;
  inputType?: string;
  name?: string;
  domId?: string;
  autocomplete?: string;
}

export const HANDOFF_TEXT = {
  passwordElement: 'That is a password field. The person types passwords in the browser window themselves. Ask them to type it, then call browse_resume.',
  passwordPage: 'This page has a password field. The person types passwords in the browser window; Atlantis does not.',
  captcha: 'The page shows a CAPTCHA or human check. Ask the person to complete it in the browser window, then call browse_resume.',
  mfaPage: 'This page asks for a verification step (two-factor or one-time code). Ask the person to complete it in the browser window, then call browse_resume.',
  mfaElement: 'That is a verification code field. The person enters the code in the browser window. Ask them to do it, then call browse_resume.',
  payment: 'Payment card field. Atlantis does not type card details. Ask the person to complete the payment in the browser window, then call browse_resume.',
  upload: 'File upload field. Ask the person to choose the file in the browser window, then call browse_resume.',
  blocked: 'Waiting for the person to finish in the browser window. Atlantis cannot act on the page until they finish and resume.',
} as const;

const CAPTCHA_TEXT = /\b(captcha|recaptcha|hcaptcha|are you (a )?(human|robot)|verify (that )?you are human|checking your browser|press (and hold|& hold)|cloudflare (challenge|turnstile)|enable javascript and cookies to continue)\b/i;
const MFA_TEXT = /\b(enter (the |your )?(verification|security|one[- ]time|2fa|mfa|authentication) code|two[- ]factor authentication|authenticator app|we (sent|texted|emailed) (a |the )?(code|verification code) to)\b/i;
const MFA_FIELD = /\b(otp|one[- ]time code|verification code|2fa code|mfa code|authenticator code|auth code|passcode)\b/i;
const CARD_FIELD = /(card ?number|cardnumber|card ?holder|credit card|debit card|\bcvc\b|\bcvv\b|expir(?:y|ation) date|card expiry)/i;

interface HandoffStore extends HandoffSnapshot {
  request: (handoff: HandoffRequest, url?: string) => void;
  resume: () => void;
}

const EMPTY: HandoffSnapshot = { active: false, kind: null, message: '', blocking: false, url: '' };

export const useBrowserHandoff = create<HandoffStore>((set) => ({
  ...EMPTY,
  request: (handoff, url = '') => set({ active: true, kind: handoff.kind, message: handoff.message, blocking: handoff.blocking, url }),
  resume: () => set({ ...EMPTY }),
}));

/** The current handoff in the shape stored on a page snapshot. Undefined when there is none. */
export function currentHandoff(): HandoffSnapshot | undefined {
  const state = useBrowserHandoff.getState();
  if (!state.active) return undefined;
  return { active: true, kind: state.kind, message: state.message, blocking: state.blocking, url: state.url };
}

function fieldText(el: HandoffElement): string {
  return `${el.label || ''} ${el.name || ''} ${el.domId || ''}`;
}

function isPasswordElement(el: HandoffElement): boolean {
  const ac = (el.autocomplete || '').toLowerCase();
  return el.inputType === 'password' || ac === 'current-password' || ac === 'new-password';
}

function isCardElement(el: HandoffElement): boolean {
  const ac = (el.autocomplete || '').toLowerCase();
  return ac.startsWith('cc-') || CARD_FIELD.test(fieldText(el));
}

function isUploadElement(el: HandoffElement): boolean {
  return el.kind === 'file' || el.inputType === 'file';
}

function isMfaElement(el: HandoffElement): boolean {
  const ac = (el.autocomplete || '').toLowerCase();
  if (ac === 'one-time-code') return true;
  return el.kind !== 'file' && MFA_FIELD.test(fieldText(el));
}

/** A handoff needed for one element before Atlantis clicks or types into it. */
export function handoffForElement(el: HandoffElement): HandoffRequest | null {
  if (isPasswordElement(el)) return { kind: 'password', blocking: false, message: HANDOFF_TEXT.passwordElement };
  if (el.kind === 'field' && isCardElement(el)) return { kind: 'payment', blocking: false, message: HANDOFF_TEXT.payment };
  if (isUploadElement(el)) return { kind: 'upload', blocking: false, message: HANDOFF_TEXT.upload };
  if (el.kind === 'field' && isMfaElement(el)) return { kind: 'mfa', blocking: false, message: HANDOFF_TEXT.mfaElement };
  return null;
}

export interface PageHandoffScan {
  text: string;
  elements: HandoffElement[];
  /** Kinds the person already handled on this page; do not raise them again until the page changes. */
  dismissed?: ReadonlySet<HandoffKind>;
}

/** A handoff the whole page needs: CAPTCHA or verification (blocking), or a password, card or file field (informational). */
export function detectPageHandoff(scan: PageHandoffScan): HandoffRequest | null {
  const { text, elements } = scan;
  const dismissed = scan.dismissed ?? new Set<HandoffKind>();
  if (!dismissed.has('captcha') && CAPTCHA_TEXT.test(text)) {
    return { kind: 'captcha', blocking: true, message: HANDOFF_TEXT.captcha };
  }
  const mfaField = elements.some((el) => el.kind === 'field' && isMfaElement(el));
  if (!dismissed.has('mfa') && (MFA_TEXT.test(text) || mfaField)) {
    return { kind: 'mfa', blocking: true, message: mfaField && !MFA_TEXT.test(text) ? HANDOFF_TEXT.mfaElement : HANDOFF_TEXT.mfaPage };
  }
  if (!dismissed.has('payment') && elements.some((el) => el.kind === 'field' && isCardElement(el))) {
    return { kind: 'payment', blocking: false, message: HANDOFF_TEXT.payment };
  }
  if (!dismissed.has('upload') && elements.some(isUploadElement)) {
    return { kind: 'upload', blocking: false, message: HANDOFF_TEXT.upload };
  }
  if (!dismissed.has('password') && elements.some(isPasswordElement)) {
    return { kind: 'password', blocking: false, message: HANDOFF_TEXT.passwordPage };
  }
  return null;
}

/** True when a click, typing or key press must wait for the person to resume. */
export function isBlockingHandoff(): boolean {
  const state = useBrowserHandoff.getState();
  return state.active && state.blocking;
}

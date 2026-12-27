/**
 * Risk of pressing something on a web page. The label is one signal only: the form it sends, where the form or link
 * goes, payment or password fields in the form, and nearby text all count. A neutral word such as "Continue" inside a
 * payment or delete flow still needs the person's yes.
 */

export type RiskCategory = 'routine' | 'form' | 'send' | 'delete' | 'payment' | 'auth' | 'upload';
export type ClickAction = 'click' | 'submit';

/** The parts of a page element that risk classification reads. Extra fields are optional for older snapshots. */
export interface RiskTarget {
  kind: string;
  label: string;
  inputType?: string;
  tag?: string;
  role?: string;
  formAction?: string;
  formMethod?: string;
  href?: string;
  name?: string;
  domId?: string;
  autocomplete?: string;
  context?: string;
  inForm?: boolean;
  formHasPayment?: boolean;
  formHasPassword?: boolean;
}

export interface ActionRisk {
  category: RiskCategory;
  /** Safe destination shown in the consent prompt (origin and path, without query or fragment). */
  destination?: string;
  /** The person must say yes every time. A site grant does not cover it. */
  sensitive: boolean;
  /** An "apply to this site" grant must never cover it. */
  neverAuto: boolean;
  /** The reason shown in the confirmation question, or null for a routine press. */
  reason: string | null;
  /** Short explanation when the risk comes from the form or target, not the label. */
  why?: string;
}

/** Origin and path of a link or form target, without query, fragment or credentials. Empty when none is known. */
export function actionDestination(el: RiskTarget): string {
  const raw = (el.href || el.formAction || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'mailto:') return `mailto:${parsed.pathname.slice(0, 80)}`;
    if (parsed.protocol === 'sms:' || parsed.protocol === 'tel:') return `${parsed.protocol}${parsed.pathname.slice(0, 80)}`;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return `${parsed.origin}${parsed.pathname}`.slice(0, 160);
  } catch {
    return '';
  }
}

const PAYMENT_LABEL = /\b(buy|buy now|purchase|pay|payment|checkout|check out|order|place order|donate|subscribe|book|reserve|renew|upgrade|deposit|withdraw|tip|transfer|billing|add to cart|card details)\b/i;
const DELETE_LABEL = /\b(delete|remove|erase|destroy|discard|deactivate|close account|uninstall|purge|reset)\b/i;
const SEND_LABEL = /\b(send|share|publish|invite|post|reply|comment|sign out|log out|logout|agree|accept|sign|consent|certify|attest|register|sign up|create account|join)\b/i;
const AUTH_LABEL = /\b(log in|sign in|login|signin|verify|2fa|mfa|authenticate|reset password|change password)\b/i;
const FORM_LABEL = /\b(submit|apply|confirm|continue|next|save|save changes|done|finish|proceed|update|ok|go|place|complete|review)\b/i;

const PAYMENT_HINT = /(?:^|[^a-z])(pay|payment|checkout|check-out|order|purchase|billing|charge|donate|subscribe|booking|reserve|transfer|withdraw|deposit|cart|invoice)(?:[^a-z]|$)/i;
const DELETE_HINT = /(?:^|[^a-z])(delete|remove|destroy|deactivate|close-?account|cancel-?(?:account|subscription|order|booking)|erase|purge|uninstall)(?:[^a-z]|$)/i;
const SEND_HINT = /(?:^|[^a-z])(send|share|publish|invite|submit|apply|confirm|sign|agree|accept|consent|register|signup|sign-up|logout|signout|log-out)(?:[^a-z]|$)/i;
const AUTH_HINT = /(?:^|[^a-z])(login|signin|sign-in|password|verify|2fa|mfa|authenticate|oauth|authorize)(?:[^a-z]|$)/i;

const PAYMENT_CONTEXT = /\b(checkout|payment|pay now|order summary|order total|total due|billing|credit card|debit card|card number|purchase)\b/i;
const DELETE_CONTEXT = /\b(delete (your )?account|close (your )?account|danger zone|permanently delete|cannot be undone)\b/i;
const AUTH_CONTEXT = /\b(sign in|log in|two[- ]factor|verification code|reset password)\b/i;

/** The label words that make a press risky without needing more page details. */
export function labelRisk(label: string): RiskCategory | null {
  const text = label || '';
  if (PAYMENT_LABEL.test(text)) return 'payment';
  if (DELETE_LABEL.test(text)) return 'delete';
  if (AUTH_LABEL.test(text)) return 'auth';
  if (SEND_LABEL.test(text)) return 'send';
  return null;
}

function versionOf(el: RiskTarget): string {
  return `${el.name ?? ''} ${el.domId ?? ''} ${el.formAction ?? ''} ${el.href ?? ''} ${el.autocomplete ?? ''}`;
}

function cardLike(el: RiskTarget): boolean {
  const ac = (el.autocomplete || '').toLowerCase();
  if (ac.startsWith('cc-')) return true;
  return /card ?number|cardnumber|card ?holder|credit card|debit card|\bcvc\b|\bcvv\b/i.test(`${el.label || ''} ${el.name || ''} ${el.domId || ''}`);
}

function semanticCategory(el: RiskTarget, signal: string): { category: RiskCategory; why: string } | null {
  if (el.formHasPayment && el.inForm) return { category: 'payment', why: 'it sends a payment form' };
  if (cardLike(el)) return { category: 'payment', why: 'it is a payment field' };
  if (DELETE_HINT.test(signal) || DELETE_CONTEXT.test(el.context ?? '')) return { category: 'delete', why: 'it targets a delete action' };
  if (el.href && /^(mailto|sms|tel):/i.test(el.href)) return { category: 'send', why: 'it opens a message or call app' };
  if (PAYMENT_HINT.test(signal) || PAYMENT_CONTEXT.test(el.context ?? '')) return { category: 'payment', why: 'it targets a payment or order flow' };
  if (AUTH_HINT.test(signal) || (el.formHasPassword && el.inForm) || AUTH_CONTEXT.test(el.context ?? '')) {
    return { category: 'auth', why: 'it sends a sign-in or verification form' };
  }
  if (SEND_HINT.test(signal)) return { category: 'send', why: 'it sends or publishes something' };
  return null;
}

function clickLike(el: RiskTarget): boolean {
  return el.kind === 'button' || el.kind === 'link' || el.kind === 'menuitem' || el.kind === 'tab' || el.inputType === 'submit';
}

function riskFor(el: RiskTarget, category: RiskCategory, why?: string): ActionRisk {
  const label = (el.label || '').trim();
  const press = `press "${label || 'this control'}"`;
  const destination = actionDestination(el);
  const withDestination = destination && category !== 'form' && category !== 'routine' ? { destination } : {};
  if (category === 'upload') {
    const forLabel = label ? ` for "${label}"` : '';
    return { category, sensitive: true, neverAuto: true, reason: `choose a file${forLabel} (${why ?? 'it uploads a file'})`, ...withDestination };
  }
  const base = labelRisk(label);
  const reason = base === category || !why ? press : `${press} (${why})`;
  if (category === 'form') {
    return { category, sensitive: false, neverAuto: false, reason: press };
  }
  const whyNote = why ?? `${category} action`;
  return { category, sensitive: true, neverAuto: true, reason, why: whyNote, ...withDestination };
}

function submitRisk(el: RiskTarget): ActionRisk {
  const destination = actionDestination(el);
  return { category: 'form', sensitive: true, neverAuto: true, reason: 'submit this form', why: 'it sends a form', ...(destination ? { destination } : {}) };
}

/** Classifies one click or form submit from the label, form, target and context. */
export function classifyAction(el: RiskTarget, action: ClickAction): ActionRisk {
  if (action === 'submit') return submitRisk(el);
  if (el.kind === 'file' || el.inputType === 'file') return riskFor(el, 'upload');
  const label = (el.label || '').trim();
  const byLabel = labelRisk(label);
  if (byLabel) {
    const why = byLabel === 'payment' && PAYMENT_CONTEXT.test(el.context ?? '') ? 'it appears to pay or order' : undefined;
    return riskFor(el, byLabel, why);
  }
  if (/\b(submit|confirm)\b/i.test(label)) return riskFor(el, 'form');
  const semantic = semanticCategory(el, versionOf(el));
  if (semantic && (clickLike(el) || semantic.category === 'payment')) return riskFor(el, semantic.category, semantic.why);
  const formPress = el.inputType === 'submit'
    || (FORM_LABEL.test(label) && (el.inForm === true || !!el.formAction))
    || (!!el.formAction && el.kind === 'button');
  if (clickLike(el) && formPress) return riskFor(el, 'form');
  return { category: 'routine', sensitive: false, neverAuto: false, reason: null };
}

/** True when pressing this needs the person's yes every time, even on a site the person allowed. */
export function isAlwaysSensitive(el: RiskTarget, action: ClickAction): boolean {
  if (action === 'submit') return true;
  return classifyAction(el, action).sensitive;
}

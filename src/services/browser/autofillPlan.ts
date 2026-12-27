/**
 * Which empty fields on a page a profile can fill, by their label. Pure: no WebView, no store.
 * One field per profile detail (the first label that matches), never a password, never a field that already has text.
 */
import type { PageElement } from './pageSnapshot';
import { PROFILE_KEYS, type AutofillProfile, type ProfileKey } from './autofillProfile';

const LABEL_PATTERNS: Record<ProfileKey, RegExp> = {
  name: /^(your |full |legal )?name$|full name|your name/i,
  email: /e-?mail/i,
  phone: /phone|mobile|telephone/i,
  address: /street|address line|^address$|address 1|address1/i,
  city: /\bcity\b|\btown\b/i,
  postcode: /post ?code|zip|postal/i,
};

const NOT_TEXT_FIELDS = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image', 'reset'];
const COVER_LETTER = /cover(ing)?\s*letter/i;

export type AutofillKey = ProfileKey | 'coverLetter';

export interface AutofillStep { id: number; label: string; key: AutofillKey; value: string }

export interface JobAutofill { coverLetter?: string }

/** The empty fields a profile can fill, plus a cover letter field when a saved job has one. Never a password or a field that already has text. */
export function planAutofill(elements: PageElement[], profile: AutofillProfile, job: JobAutofill = {}): AutofillStep[] {
  const used = new Set<ProfileKey>();
  const steps: AutofillStep[] = [];
  const letter = (job.coverLetter ?? '').trim();
  let letterDone = !letter;
  for (const el of elements) {
    if (el.kind !== 'field' || el.value || NOT_TEXT_FIELDS.includes(el.inputType ?? '') || el.inputType === 'password') continue;
    if (!letterDone && COVER_LETTER.test(el.label)) {
      letterDone = true;
      steps.push({ id: el.id, label: el.label, key: 'coverLetter', value: letter });
      continue;
    }
    const key = PROFILE_KEYS.find((k) => !used.has(k) && profile[k] && LABEL_PATTERNS[k].test(el.label));
    if (!key) continue;
    used.add(key);
    steps.push({ id: el.id, label: el.label, key, value: profile[key] });
  }
  return steps;
}

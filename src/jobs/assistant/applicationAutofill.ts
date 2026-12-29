/**
 * Field-by-field browser auto-fill plan for a job application. Pure: no browser or store.
 * It fills every empty field that matches confirmed plan values, reusable saved answers, the person's
 * autofill profile or the job's cover letter. Password, file, sensitive, signature and attestation
 * fields are never filled. Required fields with no answer become one batch of questions.
 */
import type { PageElement, PageSnapshot } from '../../services/browser/pageSnapshot';
import type { AutofillProfile } from '../../services/browser/autofillProfile';
import type { ApplicationPlan } from './applicationPlan';
import { answerValue, findSavedAnswer, normalizeQuestion, questionTokens, type AnswerBankEntry } from './applicationAnswers';
import { pageBatchQuestion, type BatchQuestion } from './applicationPacket';

export interface AutofillCandidate {
  key: string;
  label: string;
  value: string;
  source: string;
  patterns: RegExp[];
  fieldId?: string;
  /** Only fill into textareas (resume paste) or selects when true. */
  textareaOnly?: boolean;
}

export interface JobAutofillStep {
  id: number;
  label: string;
  value: string;
  key: string;
  source: string;
}

export interface JobAutofillPlan {
  steps: JobAutofillStep[];
  missing: BatchQuestion[];
  /** Empty fields that need a person action (upload, signature, sensitive disclosure). */
  manual: Array<{ id: number; label: string; reason: string }>;
}

const NEVER_FILL = /password|passcode|one[-\s]?time code|verification code|captcha|social security|\bssn\b|social insurance|bank account|routing number|credit card|card number|security code|\bcvv\b|signature|sign here|attest|certif(?:y|ication that)|date of birth|\bdob\b|gender|race\b|ethnicity|veteran|disability|voluntary|pronouns|current salary|salary history|previous salary/i;
const NOT_TEXT_TYPES = new Set(['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image', 'reset', 'password']);

function normalizedHaystack(el: PageElement): string {
  return [el.label, el.name, el.domId, el.autocomplete, el.role, el.context]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstName(fullName: string): string {
  const clean = fullName.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const comma = clean.indexOf(',');
  if (comma > 0) return clean.slice(comma + 1).trim().split(/\s+/)[0] ?? '';
  return clean.split(/\s+/)[0] ?? '';
}

function lastName(fullName: string): string {
  const clean = fullName.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const comma = clean.indexOf(',');
  if (comma > 0) return clean.slice(0, comma).trim();
  const parts = clean.split(/\s+/);
  return parts.length > 1 ? parts.slice(-1)[0] : '';
}

function planValue(plan: ApplicationPlan, id: string): string {
  const field = plan.fields.find((item) => item.id === id && item.status === 'fill');
  return field?.value?.trim() ?? '';
}

/** Builds values from confirmed plan fields, the form autofill profile and the cover letter. */
export function autofillCandidates(input: {
  plan: ApplicationPlan;
  profile?: Partial<AutofillProfile>;
  coverLetter?: string;
  resumeText?: string;
  bank?: AnswerBankEntry[];
  job?: { company?: string };
}): AutofillCandidate[] {
  const out: AutofillCandidate[] = [];
  // eslint-disable-next-line max-params -- local helper keeps the candidate table readable
  const add = (key: string, label: string, value: string | undefined, source: string, patterns: RegExp[], extra: Partial<AutofillCandidate> = {}) => {
    const text = String(value ?? '').trim();
    if (text) out.push({ key, label, value: text, source, patterns, ...extra });
  };
  const fullName = planValue(input.plan, 'name') || String(input.profile?.name ?? '').trim();
  add('name', 'Full name', fullName, 'confirmed profile', [/full (?:legal )?name|^name$|your name/i]);
  if (fullName.split(/\s+/).length > 1) {
    add('first_name', 'First name', firstName(fullName), 'confirmed profile', [/first name|given name|^first$/i]);
    add('last_name', 'Last name', lastName(fullName), 'confirmed profile', [/last name|surname|family name|^last$/i]);
  }
  add('email', 'Email', planValue(input.plan, 'email') || input.profile?.email, 'confirmed profile', [/e-?mail/i]);
  add('phone', 'Phone', planValue(input.plan, 'phone') || input.profile?.phone, 'confirmed profile', [/phone|mobile|telephone|cell/i]);
  add('location', 'Location', planValue(input.plan, 'location') || [input.profile?.city, input.profile?.postcode].filter(Boolean).join(', '), 'confirmed profile', [/location|where are you (?:based|located)|city, state|current location/i]);
  add('address', 'Street address', input.profile?.address, 'autofill profile', [/street|address line|address 1|address1|^address$/i]);
  add('city', 'City', input.profile?.city, 'autofill profile', [/^\s*city\b|\bcity\b|\btown\b/i]);
  add('postcode', 'Postcode', input.profile?.postcode, 'autofill profile', [/post ?code|zip|postal/i]);

  const employment = planValue(input.plan, 'employment');
  add('employment', 'Employment history', employment, 'confirmed profile', [/employment|work (?:history|experience)|job history|current (?:job|employer|position|title)|most recent employer|previous employers?/i]);
  add('education', 'Education', planValue(input.plan, 'education'), 'confirmed profile', [/education|school|university|college|degree|highest (?:level of )?education/i]);
  add('software', 'Software and tools', planValue(input.plan, 'software'), 'confirmed profile', [/software|tools|systems|technical skills|skills\b|applications\b/i]);
  add('certifications', 'Certifications', planValue(input.plan, 'certifications'), 'confirmed profile', [/certif|licen[cs]e|credential/i]);
  add('years_experience', 'Years of experience', planValue(input.plan, 'years_experience'), 'confirmed profile', [/years? (?:of )?experience|how many years|experience in years/i]);
  add('why_company', 'Why this company', planValue(input.plan, 'why_company'), 'confirmed profile', [/why (?:do you want|are you interested|this company|work (?:here|for us|with us)|apply)|what interests you|motivation for (?:applying|this role)/i]);
  add('behavioral', 'Behavioral answer', planValue(input.plan, 'behavioral'), 'confirmed profile', [/tell (?:us|me) about|describe a (?:time|situation)|give (?:an|one) example|behavioral|failure|mistake|challenge|conflict|difficult (?:client|colleague|person)|accomplish|proud|problem you solved|time (?:when|you)/i]);
  add('technical', 'Technical answer', planValue(input.plan, 'technical'), 'confirmed profile', [/technical (?:question|assessment)|explain how|describe how you/i]);
  add('pay', 'Desired pay', planValue(input.plan, 'pay'), 'approved range', [/desired (?:salary|pay)|expected (?:salary|pay)|salary (?:requirement|expectation)|pay (?:requirement|expectation)|hourly rate|wage expectation|compensation expectation/i]);

  add('cover_letter', 'Cover letter', input.coverLetter, 'saved cover letter', [/cover(?:ing)?\s*letter|message to (?:the )?(?:hiring|employer)|tell us why you/i]);
  add('resume_text', 'Resume text', input.resumeText, 'saved resume', [/paste (?:your )?resume|resume text|cv text|resume\b|\bcv\b/i], { textareaOnly: true });

  for (const entry of input.bank ?? []) {
    const value = answerValue(entry);
    if (!value) continue;
    // A why-this-company answer belongs only to the employer it was written for.
    if (entry.kind === 'why_company') {
      const scope = normalizeQuestion(input.job?.company ?? '');
      if (!scope || !entry.key.startsWith(`${scope}|`)) continue;
    }
    const labelWords = questionTokens(entry.label || '').filter((word) => word.length > 2);
    const words = (labelWords.length ? labelWords : questionTokens(`${entry.label} ${entry.question}`).filter((word) => word.length > 3)).slice(0, 8);
    if (!words.length) continue;
    const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    add(`bank:${entry.key}`, entry.label || entry.question, value, 'saved answer', [new RegExp(escaped.slice(0, 6).join('.*'), 'i')], {
      ...(entry.fieldId ? { fieldId: entry.fieldId } : {}),
    });
  }
  return out;
}

const SINGLE_USE_KEYS = new Set(['behavioral', 'technical', 'why_company', 'cover_letter', 'resume_text']);
const isSingleUse = (candidate: AutofillCandidate): boolean => SINGLE_USE_KEYS.has(candidate.key) || candidate.key.startsWith('bank:');

function chooseCandidate(el: PageElement, candidates: AutofillCandidate[], usedSingle: Set<string>): AutofillCandidate | undefined {
  const hay = normalizedHaystack(el);
  if (!hay || NEVER_FILL.test(hay)) return undefined;
  const tag = (el.tag ?? '').toLowerCase();
  for (const candidate of candidates) {
    if (isSingleUse(candidate) && usedSingle.has(candidate.key)) continue;
    if (candidate.textareaOnly && tag !== 'textarea' && tag !== 'div') continue;
    if (candidate.patterns.some((pattern) => pattern.test(hay))) return candidate;
  }
  return undefined;
}

function chooseOption(el: PageElement, value: string): string | undefined {
  if (!el.options?.length) return value;
  const wanted = value.trim().toLowerCase();
  const exact = el.options.find((option) => option.trim().toLowerCase() === wanted);
  if (exact) return exact;
  return el.options.find((option) => option.trim().toLowerCase().includes(wanted) || wanted.includes(option.trim().toLowerCase()));
}

/** Maps a page label to the plan field that already asks for the same information. */
function planFieldForLabel(label: string): string | undefined {
  const clean = label.replace(/\s+/g, ' ').trim();
  if (/employment|work (?:history|experience)|job history|current (?:job|employer|position|title)|previous employer/i.test(clean)) return 'employment';
  if (/why (?:do you want|are you interested|this company|work (?:here|for us|with us)|apply)|what interests you|tell us why/i.test(clean)) return 'why_company';
  if (/tell (?:us|me) about|describe a (?:time|situation)|give (?:an|one) example|behavioral|failure|mistake|challenge|conflict|difficult (?:client|colleague|person)|accomplish|proud|problem you solved|time (?:when|you)/i.test(clean)) return 'behavioral';
  if (/education|school|university|college|degree/i.test(clean)) return 'education';
  if (/certif|licen[cs]e/i.test(clean)) return 'certifications';
  if (/software|tools|technical skills/i.test(clean)) return 'software';
  if (/desired (?:salary|pay)|expected (?:salary|pay)|salary requirement|pay expectation/i.test(clean)) return 'pay';
  return undefined;
}

function planAlreadyAsks(plan: ApplicationPlan, label: string): boolean {
  const kind = planFieldForLabel(label);
  if (!kind) return false;
  return plan.fields.some((field) => field.id === kind && field.status === 'ask');
}

function manualReason(el: PageElement): string | null {
  const label = el.label || '';
  if (el.kind === 'file' || el.inputType === 'file') return 'A file upload needs the person to choose the file in the browser.';
  if (el.inputType === 'password') return 'Passwords are typed by the person only.';
  if (/signature|sign here|attest|certif(?:y|ication that)/i.test(label)) return 'Signature or attestation: the person must complete this themselves.';
  if (/gender|race\b|ethnicity|veteran|disability|voluntary|pronouns|date of birth|\bdob\b|social security|\bssn\b/i.test(label)) return 'Sensitive or voluntary disclosure: the person answers this themselves.';
  return null;
}

/**
 * Produces the fill steps and the batch of missing questions for a page snapshot.
 * Existing values are left untouched; required empty fields with no answer become questions.
 */
// eslint-disable-next-line complexity -- one sequential classifier keeps fill steps and batch questions in the same order
export function planJobAutofill(input: {
  page: Pick<PageSnapshot, 'elements'>;
  plan: ApplicationPlan;
  bank?: AnswerBankEntry[];
  profile?: Partial<AutofillProfile>;
  coverLetter?: string;
  resumeText?: string;
  job?: { company?: string };
}): JobAutofillPlan {
  const candidates = autofillCandidates(input);
  const steps: JobAutofillStep[] = [];
  const missing: BatchQuestion[] = [];
  const manual: JobAutofillPlan['manual'] = [];
  const usedValues = new Set<string>();
  const usedSingle = new Set<string>();
  const seenQuestionKeys = new Set<string>();

  for (const el of input.page.elements) {
    if (el.disabled) continue;
    if (el.kind === 'file' || el.inputType === 'file') {
      manual.push({ id: el.id, label: el.label || 'File upload', reason: 'The person chooses the file in the browser.' });
      continue;
    }
    if (el.kind !== 'field') continue;
    if (NOT_TEXT_TYPES.has(el.inputType ?? '') && el.tag?.toLowerCase() !== 'select') continue;
    if ((el.value ?? '').trim()) continue;
    const reason = manualReason(el);
    if (reason) {
      if (el.required) manual.push({ id: el.id, label: el.label || 'Field', reason });
      continue;
    }
    const candidate = chooseCandidate(el, candidates, usedSingle);
    if (candidate) {
      const value = el.options?.length ? chooseOption(el, candidate.value) : candidate.value;
      if (value) {
        const fingerprint = `${el.id}:${value}`;
        if (!usedValues.has(fingerprint)) {
          usedValues.add(fingerprint);
          if (isSingleUse(candidate)) usedSingle.add(candidate.key);
          steps.push({ id: el.id, label: el.label || candidate.label, value, key: candidate.key, source: candidate.source });
        }
        continue;
      }
    }
    const required = el.required === true || /tell (?:us|me) about|why (?:do|are|should)|describe a|explain how/i.test(el.label ?? '');
    if (!required) continue;
    if (planAlreadyAsks(input.plan, el.label ?? '')) continue;
    const item = pageBatchQuestion(el.label || `field ${el.id}`, { required: true, ...(el.options?.length ? { options: el.options } : {}) });
    if (seenQuestionKeys.has(item.key)) continue;
    seenQuestionKeys.add(item.key);
    const labelKey = normalizeQuestion(el.label || '');
    const sameAsPlan = labelKey && input.plan.fields.some((field) => field.status === 'ask' && normalizeQuestion(field.label) === labelKey);
    if (sameAsPlan) continue;
    // If the same question was answered previously, fill it from the bank on this pass.
    const saved = findSavedAnswer(input.bank ?? [], item.question, { key: item.key });
    if (saved) {
      const value = answerValue(saved);
      if (value) {
        const selected = el.options?.length ? chooseOption(el, value) : value;
        if (selected) {
          steps.push({ id: el.id, label: el.label || saved.label, value: selected, key: saved.key, source: 'saved answer' });
          continue;
        }
      }
    }
    missing.push(item);
  }
  return { steps, missing, manual };
}

/** Finds the most likely final submit button on the page. "Apply now" is only a final submit when the page already shows application fields. */
export function findSubmitControl(elements: PageElement[], opts: { onApplicationForm?: boolean } = {}): PageElement | undefined {
  const buttons = elements.filter((el) => (el.kind === 'button' || (el.kind === 'field' && (el.inputType === 'submit' || el.inputType === 'button'))) && !el.disabled);
  const exact = opts.onApplicationForm
    ? /^(?:submit(?: application)?|send application|apply(?: now)?|finish(?: application)?|complete application|send)$/i
    : /^(?:submit(?: application)?|send application|finish(?: application)?|complete application|send)$/i;
  const broad = opts.onApplicationForm
    ? /\b(?:submit|send application|apply now)\b/i
    : /\b(?:submit|send application)\b/i;
  return buttons.find((el) => exact.test((el.label ?? '').trim())) ?? buttons.find((el) => broad.test(el.label ?? ''));
}

/** Reads a real confirmation reference from the page text after a submission. Headings and generic words are rejected. */
export function confirmationFromPage(text: string): string | undefined {
  const clean = String(text ?? '').replace(/\s+/g, ' ');
  const patterns = [
    /(?:confirmation|reference|application)\s+(?:number|no\.?|id|code|ref(?:erence)?)\s*(?:[:#-]\s*)?([A-Z0-9][A-Z0-9_-]{2,})\b/i,
    /(?:confirmation|reference)\s*[:#-]\s*([A-Z0-9][A-Z0-9_-]{2,})\b/i,
    /(?:thank you|application (?:was |has been )?submitted|received your application)[^.]{0,120}?(?:confirmation|reference)(?:\s+(?:number|no\.?|id|code))?\s*[:#-]\s*([A-Z0-9][A-Z0-9_-]{2,})\b/i,
  ];
  const generic = /^(?:here|below|above|number|id|code|reference|confirmation|your|this|that|will|sent|provided|status|form|details|summary|information|portal|page|submitted|received|successful|success|complete|completed|thank|you|date|time|email|name|phone|address|position|job|apply|application)$/i;
  for (const pattern of patterns) {
    const match = pattern.exec(clean);
    const token = match?.[1]?.trim() ?? '';
    if (!token || generic.test(token)) continue;
    // A real identifier has at least one digit and is not a plain word such as "Form" or "Status".
    if (/\d/.test(token) && token.length >= 3) return token;
  }
  return undefined;
}

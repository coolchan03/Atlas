/**
 * Auto-apply progression for one saved job:
 * 1. Build the plan from confirmed profile, resume, research and reusable saved answers.
 * 2. Open the saved posting link in the in-app browser and fill every field it can match.
 * 3. Collect every remaining question (form and page) into one packet, saved with the link.
 * 4. Later, reuse saved answers, refine them and fill again.
 * 5. Submit only under explicit authorized_automatic policy, standing authorization, accepted site rules,
 *    exact readiness checks and a real confirmation reference from the page. Otherwise pause for the person.
 * Nothing is invented and no submission is recorded without a site reference.
 */
import type { Job } from './jobs';
import { useJobs } from './jobStore';
import { useResumeFiles, type ResumeFile } from '../resume/resumeStore';
import { useAboutMe } from '../stores/aboutMeStore';
import { useAutofillProfile } from '../services/browser/autofillProfile';
import { useJobPreferences } from './jobPreferences';
import { useJobAssistant } from './assistant/assistantStore';
import type { ApplicationDraft } from './assistant/applicationDraft';
import { getJobAssistantDeps, liveBrowserApplyAdapter, type BrowserApplyAdapter } from './jobAssistantRuntime';
import type { PageElement, PageSnapshot } from '../services/browser/pageSnapshot';
import { buildRefinedResumeText, type AnswerBankEntry } from './assistant/applicationAnswers';
import { buildApplicationPacket, type ApplicationPacket, type BatchQuestion, type FilledFieldRecord, type PacketStatus } from './assistant/applicationPacket';
import { planJobApplication, chosenResumeFor } from './assistant/applicationWorkflow';
import { confirmationFromPage, findSubmitControl, planJobAutofill } from './assistant/applicationAutofill';
import { approvalForRequest, buildApplicationRequest, buildDefaultApplicationDraft } from './assistant/applicationRequest';
import { checkSubmissionReadiness, isRealConfirmationRef } from './assistant/submissionChecks';
import { abortSubmissionBeforeSend, beginSubmission, executeSubmission, markSubmissionOutcomeUnknown } from './assistant/submission';
import type { SubmissionAdapter, SubmissionRecord, SubmissionRequest } from './assistant/submissionTypes';
import { resolveSubmissionPolicy } from './assistant/applicationEvidence';

export interface AutoApplyOptions {
  now?: number;
  /** False makes this a fill-only pass even when automatic submission is authorized. */
  submitAuthorized?: boolean;
  browser?: BrowserApplyAdapter;
}

export interface AutoApplyResult {
  jobId: string;
  status: PacketStatus;
  url?: string;
  filled: FilledFieldRecord[];
  questions: BatchQuestion[];
  pageQuestions: BatchQuestion[];
  manual: Array<{ id: number; label: string; reason: string }>;
  submitted: boolean;
  confirmationRef?: string;
  packet: ApplicationPacket;
  message: string;
  error?: string;
}

interface TypedFill { id: number; label: string; value: string }

interface FillOutcome {
  page: PageSnapshot | null;
  filled: FilledFieldRecord[];
  typed: TypedFill[];
  pageQuestions: BatchQuestion[];
  manual: AutoApplyResult['manual'];
  lastError?: string;
}

/** Jobs with a submission being pressed right now, so two runs can never press the button for the same job. */
const inFlightSubmissions = new Set<string>();

function normalizePageUrl(url: string | undefined): string {
  try {
    const parsed = new URL(String(url ?? ''));
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return String(url ?? '').trim().toLowerCase();
  }
}

/** The form structure the person reviewed, ignoring values so a fresh read of the same filled form matches. */
function pageSignature(page: PageSnapshot): string {
  return page.elements
    .filter((element) => element.kind === 'field' || element.kind === 'button')
    .map((element) => `${element.kind}:${element.inputType ?? ''}:${(element.label ?? '').replace(/\s+/g, ' ').trim().toLowerCase()}`)
    .join('|');
}

function isClickRefusal(message: unknown): boolean {
  return typeof message === 'string' && (/nothing was pressed|did not allow|cannot|blocked|needs you/i.test(message) || /^needs?\b/i.test(message));
}

/** Persists one submission record and confirms it is really in the store (the lock and recovery depend on it). */
function persistSubmission(record: SubmissionRecord): { ok: boolean; error?: string } {
  try {
    useJobAssistant.getState().addSubmission(record);
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : 'The attempt could not be saved.' };
  }
  const stored = useJobAssistant.getState().submissions.some((item) => item.id === record.id && item.status === record.status);
  return stored ? { ok: true } : { ok: false, error: 'The attempt was not kept in the submission log.' };
}

/** Re-reads the page right before submitting: it must still be the reviewed form with the intended values. */
function reviewBeforeSubmit(input: {
  original: PageSnapshot;
  fresh: PageSnapshot;
  typed: TypedFill[];
}): { ok: boolean; control?: PageElement; reason?: string } {
  const { original, fresh, typed } = input;
  if (fresh.handoff?.active) return { ok: false, reason: `The page needs you before submitting: ${fresh.handoff.message}` };
  if (!fresh.elements.length) return { ok: false, reason: 'The page could not be read right before submitting.' };
  if (normalizePageUrl(fresh.url) !== normalizePageUrl(original.url)) {
    return { ok: false, reason: `The page changed before submitting (it is now at ${fresh.url || 'another address'}). Review it again.` };
  }
  if (pageSignature(fresh) !== pageSignature(original)) {
    return { ok: false, reason: 'The form changed after it was filled. Review the page and run auto-fill again.' };
  }
  const control = findSubmitControl(fresh.elements, {
    onApplicationForm: fresh.elements.some((element) => element.kind === 'field' && element.inputType !== 'hidden'),
  });
  if (!control) return { ok: false, reason: 'No submit control was found on the page. Review and submit it in the browser.' };
  const latest = new Map<number, TypedFill>();
  for (const step of typed) latest.set(step.id, step);
  // Compare values only when this page reader reports field values at all; a reader that never exposes values
  // still gets the URL, form structure and submit-control checks above.
  const reportsValues = fresh.elements.some((element) => element.kind === 'field' && element.value !== undefined);
  for (const step of latest.values()) {
    const element = fresh.elements.find((item) => item.id === step.id);
    if (!element) return { ok: false, reason: `The filled field "${step.label}" is no longer on the page. Review it again.` };
    if (reportsValues && String(element.value ?? '') !== step.value) {
      return { ok: false, reason: `The filled field "${step.label}" does not match the reviewed value. Check it in the browser before submitting.` };
    }
  }
  return { ok: true, control };
}

function pageText(page: PageSnapshot): string {
  const chunks = page.document?.chunks?.map((chunk) => chunk.text).join('\n') ?? '';
  return `${page.text ?? ''}\n${chunks}`.trim();
}

function questionLine(question: BatchQuestion): string {
  return `- ${question.label}: ${question.question}`;
}

function refinedResumeFor(job: Job, chosen: ResumeFile | undefined, bank: AnswerBankEntry[]): string | undefined {
  if (!chosen) return undefined;
  const next = buildRefinedResumeText(chosen.text, bank, { jobId: job.id, employer: job.company });
  return next !== chosen.text.trim() ? next : undefined;
}

function addMissing(list: BatchQuestion[], item: BatchQuestion): void {
  if (!list.some((question) => question.key === item.key)) list.push(item);
}

/** Fills every known field, up to two passes so conditional fields revealed by the first pass can be filled too. */
async function fillKnownFields(input: {
  browser: BrowserApplyAdapter;
  page: PageSnapshot;
  job: Job;
  plan: ReturnType<typeof planJobApplication>;
  bank: AnswerBankEntry[];
  resumeText?: string;
}): Promise<FillOutcome> {
  const { browser, job, plan, bank } = input;
  let page: PageSnapshot | null = input.page;
  let lastError: string | undefined;
  const filled: FilledFieldRecord[] = [];
  const typed: TypedFill[] = [];
  const pageQuestions: BatchQuestion[] = [];
  const manual: AutoApplyResult['manual'] = [];
  const done = new Set<string>();
  for (let pass = 0; pass < 2 && page; pass += 1) {
    const fillPlan = planJobAutofill({
      page, plan, bank,
      profile: useAutofillProfile.getState().profile,
      coverLetter: job.coverLetter,
      resumeText: input.resumeText,
      job,
    });
    for (const item of fillPlan.missing) addMissing(pageQuestions, item);
    for (const item of fillPlan.manual) if (!manual.some((row) => row.id === item.id && row.label === item.label)) manual.push(item);
    let changed = 0;
    for (const step of fillPlan.steps) {
      const key = `${step.id}:${step.value}`;
      if (done.has(key)) continue;
      try {
        await browser.type({ id: step.id, text: step.value });
        done.add(key);
        changed += 1;
        typed.push({ id: step.id, label: step.label, value: step.value });
        if (!filled.some((row) => row.id === step.id && row.label === step.label)) filled.push({ id: step.id, label: step.label, source: step.source });
      } catch (cause) {
        lastError = cause instanceof Error ? cause.message : 'A field could not be filled.';
      }
    }
    if (!changed) break;
    try {
      page = await browser.read();
    } catch (cause) {
      lastError = cause instanceof Error ? cause.message : 'The filled page could not be read again.';
      break;
    }
  }
  return { page, filled, typed, pageQuestions, manual, ...(lastError ? { lastError } : {}) };
}

interface SubmitOutcome {
  submitted: boolean;
  confirmationRef?: string;
  status?: PacketStatus;
  message?: string;
  lastError?: string;
  submitBlocker?: string;
}

/** Presses the final submit control only when every standing authorization and readiness check passes. */
// eslint-disable-next-line complexity -- safety checks stay together before the single submit action
async function tryAutomaticSubmit(input: {
  job: Job;
  plan: ReturnType<typeof planJobApplication>;
  app: ApplicationDraft;
  page: PageSnapshot | null;
  browser: BrowserApplyAdapter;
  resumes: ResumeFile[];
  defaultResumeId: string | null;
  now: number;
  missingCount: number;
  draft: string;
  submitAuthorized: boolean;
  typed: TypedFill[];
  fillError?: string;
}): Promise<SubmitOutcome> {
  const { job, plan, app, page, browser, resumes, defaultResumeId, now, missingCount, draft, submitAuthorized, typed } = input;
  if (!page || !submitAuthorized || missingCount > 0 || page.handoff?.active) return { submitted: false };
  if (input.fillError) {
    return { submitted: false, submitBlocker: `Field filling failed (${input.fillError}). Automatic submission stopped so the page can be checked first.` };
  }
  if (resolveSubmissionPolicy(app.policy) !== 'authorized_automatic' || app.siteRulesAllowAutomatic !== true) return { submitted: false };
  const fresh = useJobAssistant.getState();
  const draftForSend = app.draft?.trim() ? app.draft : draft;
  const baseRequest = buildApplicationRequest({
    job: { ...job, coverLetter: job.coverLetter },
    app: { ...app, draft: draftForSend }, plan, authorization: fresh.authorizations[job.id],
    resumes, defaultResumeId, now, policy: 'authorized_automatic', draft: draftForSend, approvedDraft: draftForSend,
  });
  const approved = { ...baseRequest, approval: approvalForRequest(baseRequest, now) };
  const history = fresh.submissions.filter((item) => item.jobId === job.id);
  const check = checkSubmissionReadiness({ request: approved, history, now });
  if (!check.ready) return { submitted: false, submitBlocker: check.blockers.map((item) => item.message).join(' ') };
  const control = findSubmitControl(page.elements, { onApplicationForm: page.elements.some((el) => el.kind === 'field' && el.inputType !== 'hidden') });
  if (!control || !browser.click) return { submitted: false, submitBlocker: 'No submit control was found on the page. Review and submit it in the browser.' };
  if (inFlightSubmissions.has(job.id)) {
    return { submitted: false, submitBlocker: 'A submission for this job is already in progress. Check the portal before trying again; Atlantis will not press submit twice.' };
  }
  // The attempt is created and saved BEFORE anything is pressed, so a crash, duplicate run or refusal can never allow a second press.
  const begun = beginSubmission({ request: approved, history, now, id: `sub-browser-${now}-${job.id}` });
  if (begun.record.status !== 'submitting') {
    return { submitted: false, submitBlocker: begun.check.blockers.map((item) => item.message).join(' ') || 'Submission readiness changed before sending.' };
  }
  inFlightSubmissions.add(job.id);
  const stopBeforeSend = (reason: string, at: number): SubmitOutcome => {
    const paused = abortSubmissionBeforeSend(begun.record, reason, at);
    const saved = persistSubmission(paused);
    const message = saved.ok ? reason : `${reason} The stopped attempt could not be saved; check Job applications before trying again.`;
    return { submitted: false, submitBlocker: message };
  };
  try {
    const saved = persistSubmission(begun.record);
    if (!saved.ok) {
      return { submitted: false, submitBlocker: `The attempt could not be saved before sending (${saved.error}). Nothing was pressed.` };
    }
    const maySubmit = (): boolean => submitAuthorized && fresh.authorizations[job.id]?.revokedAt === undefined;
    // Read the page again right before submitting: it must still show the reviewed form with the intended values.
    let freshPage: PageSnapshot;
    try {
      freshPage = await browser.read();
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : 'The page could not be read again.';
      return stopBeforeSend(`The page could not be read right before submitting (${reason}). Nothing was pressed; run auto-fill again.`, now + 1);
    }
    const review = reviewBeforeSubmit({ original: page, fresh: freshPage, typed });
    if (!review.ok || !review.control) {
      return stopBeforeSend(review.reason ?? 'The page did not pass the final review before submitting. Nothing was pressed.', now + 1);
    }
    let clickMessage: string;
    try {
      clickMessage = await browser.click(review.control.id, maySubmit);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : 'The submit press raised an error.';
      const unknown = markSubmissionOutcomeUnknown(begun.record, `Submission unconfirmed: the submit press raised an error (${reason}). Check the portal; Atlantis will not send it again.`, now + 1);
      const kept = persistSubmission(unknown);
      const message = `Submission unconfirmed: the submit press raised an error (${reason}). Check the portal before trying again; Atlantis will not send it again.${kept.ok ? '' : ' The result could not be saved.'}`;
      return { submitted: false, status: 'needs_review', lastError: message, message };
    }
    if (isClickRefusal(clickMessage)) {
      return stopBeforeSend(clickMessage || 'The page did not allow the submit press. Nothing was pressed.', now + 1);
    }
    let after: PageSnapshot | null = null;
    let ref: string | undefined;
    let readError: string | undefined;
    const adapter: SubmissionAdapter = {
      submit: async () => {
        try {
          after = await browser.read();
          ref = confirmationFromPage(pageText(after));
        } catch (cause) {
          readError = cause instanceof Error ? cause.message : 'The page could not be read after the submit press.';
        }
        return ref && isRealConfirmationRef(ref)
          ? { outcome: 'confirmed' as const, confirmationRef: ref }
          : { outcome: 'unknown' as const, detail: readError ?? 'The page did not show a confirmation reference.' };
      },
      reconcile: async () => ({ found: false }),
    };
    // The saved in-flight record is updated with the outcome right after the press, so a missing reference never allows a second press.
    const executed = await executeSubmission({ record: begun.record, request: approved, adapter, now: now + 1 });
    const kept = persistSubmission(executed.record);
    const keepNote = kept.ok ? '' : ` The result could not be saved (${kept.error}); check Job applications before trying again.`;
    if (executed.record.status === 'submitted' && executed.record.confirmationRef) {
      const confirmationRef = executed.record.confirmationRef;
      return { submitted: true, confirmationRef, status: 'submitted', message: `Application submitted under standing authorization. Confirmation ${confirmationRef} was recorded from the site.${keepNote}` };
    }
    const handoff = (after as PageSnapshot | null)?.handoff;
    const notConfirmed = handoff?.active
      ? `The page needs you before it can submit: ${handoff.message} The attempt is saved as unconfirmed; check the portal before trying again.`
      : readError
        ? `The submit button was pressed, but the page could not be read again: ${readError} The attempt is saved as unconfirmed; check the portal before trying again.`
        : 'The submit button was pressed, but the page did not show a confirmation reference. Check the portal; Atlantis will not send it again.';
    return { submitted: false, status: 'needs_review', lastError: `${notConfirmed}${keepNote}`, message: `${notConfirmed}${keepNote}` };
  } finally {
    inFlightSubmissions.delete(job.id);
  }
}

interface PersistInput {
  job: Job;
  plan: ReturnType<typeof planJobApplication>;
  existing?: ApplicationPacket;
  pageQuestions: BatchQuestion[];
  filled: FilledFieldRecord[];
  manual: AutoApplyResult['manual'];
  url?: string;
  now: number;
  chosen?: ResumeFile;
  status?: PacketStatus;
  message: string;
  lastError?: string;
  submitted: boolean;
  confirmationRef?: string;
}

/** Saves the final packet and returns the result, adding the saved questions when any remain. */
function persistResult(input: PersistInput): AutoApplyResult {
  const state = useJobAssistant.getState();
  const refinedResume = refinedResumeFor(input.job, input.chosen, state.answerBank);
  const packet = buildApplicationPacket({
    job: input.job, plan: input.plan, bank: state.answerBank, pageQuestions: input.pageQuestions,
    filledFields: input.filled, existing: input.existing, now: input.now,
    ...(refinedResume ? { refinedResume } : {}),
    ...(input.status ? { status: input.status } : {}),
    message: input.message,
    ...(input.lastError ? { lastError: input.lastError } : {}),
  });
  state.setPacket(input.job.id, packet);
  const questionNote = packet.questions.length && !input.message.includes('question')
    ? ` ${packet.questions.length} question${packet.questions.length === 1 ? '' : 's'} saved together: ${packet.questions.slice(0, 3).map(questionLine).join(' ')}`
    : '';
  return {
    jobId: input.job.id, status: packet.status, ...(input.url ? { url: input.url } : {}),
    filled: input.filled, questions: packet.questions, pageQuestions: packet.pageQuestions, manual: input.manual,
    submitted: input.submitted, ...(input.confirmationRef ? { confirmationRef: input.confirmationRef } : {}),
    packet, message: `${input.message}${questionNote}`.trim(), ...(input.lastError ? { error: input.lastError } : {}),
  };
}

/**
 * Fills known facts in the browser and saves one batch of the remaining questions with the job link.
 * With an explicit automatic policy and valid standing authorization, it can press the page's submit
 * control and records a submission only when the page shows a real confirmation reference.
 */
// eslint-disable-next-line complexity -- one ordered flow keeps fill, questions, draft and submit visible together
export async function autoApplyJobInBrowser(jobOrId: Job | string, opts: AutoApplyOptions = {}): Promise<AutoApplyResult> {
  const now = opts.now ?? Date.now();
  const job = typeof jobOrId === 'string' ? useJobs.getState().jobs.find((item) => item.id === jobOrId) : jobOrId;
  if (!job) throw new Error('That saved job was not found.');
  const state = useJobAssistant.getState();
  const app = state.applications[job.id] ?? {};
  const resumeState = useResumeFiles.getState();
  const chosen = chosenResumeFor({ job, resumes: resumeState.files, defaultResumeId: resumeState.inUseId });
  const plan = planJobApplication({
    job, app, brief: state.briefs[job.id],
    experiences: state.experiences, useOnceExperience: state.useOnceExperience,
    resumes: resumeState.files, defaultResumeId: resumeState.inUseId,
    about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences,
    bank: state.answerBank, now,
  });
  const existing = state.packets[job.id];
  const url = job.applicationUrl ?? job.link;
  const browser = opts.browser ?? getJobAssistantDeps().browserApply ?? liveBrowserApplyAdapter();
  if (!url) {
    return persistResult({
      job, plan, existing, pageQuestions: [], filled: [], manual: [], now, chosen,
      status: 'needs_answers', submitted: false,
      message: 'No posting link is saved. Add the link so Atlantis can fill the form and keep the questions with it.',
    });
  }
  let page: PageSnapshot | null = null;
  let openError: string | undefined;
  try {
    page = await browser.open(url);
  } catch (cause) {
    openError = cause instanceof Error ? cause.message : 'The browser could not open the posting.';
  }
  if (!page) {
    return persistResult({
      job, plan, existing, pageQuestions: existing?.pageQuestions ?? [], filled: [], manual: [], url, now, chosen,
      submitted: false, lastError: openError,
      message: `The link is saved, but the browser could not open it: ${openError}`,
    });
  }
  const fill = await fillKnownFields({ browser, page, job, plan, bank: state.answerBank, resumeText: chosen?.text });
  const fresh = useJobAssistant.getState();
  const currentApp = fresh.applications[job.id] ?? app;
  const draft = currentApp.draft?.trim() ? currentApp.draft : buildDefaultApplicationDraft(plan, job);
  if (!currentApp.draft?.trim() && draft.trim()) fresh.setApplication(job.id, { draft, planProgress: plan.progress });
  const auto = buildApplicationPacket({
    job, plan, bank: fresh.answerBank, pageQuestions: fill.pageQuestions, filledFields: fill.filled, existing, now,
  });
  const submit = await tryAutomaticSubmit({
    job, plan, app: currentApp, page: fill.page, browser, resumes: resumeState.files, defaultResumeId: resumeState.inUseId,
    now, missingCount: auto.questions.length, draft, submitAuthorized: opts.submitAuthorized === true,
    typed: fill.typed, ...(fill.lastError ? { fillError: fill.lastError } : {}),
  });
  let status = submit.status;
  let message = submit.message ?? '';
  let lastError = submit.lastError ?? fill.lastError;
  if (!submit.submitted && auto.questions.length) {
    status = 'needs_answers';
    message = `Filled ${fill.filled.length} known field${fill.filled.length === 1 ? '' : 's'}. ${auto.questions.length} question${auto.questions.length === 1 ? '' : 's'} still need your answer. They are saved together with the link.`;
  } else if (!status) {
    status = fill.filled.length > 0 ? 'needs_review' : 'ready_to_fill';
    const manualNote = fill.manual.length
      ? ` ${fill.manual.length} field${fill.manual.length === 1 ? '' : 's'} need${fill.manual.length === 1 ? 's' : ''} you (upload, signature or sensitive choice).`
      : '';
    message = fill.filled.length
      ? `Filled ${fill.filled.length} field${fill.filled.length === 1 ? '' : 's'} in the browser.${manualNote} Review and submit in the browser.`
      : 'No empty field on this page matched the saved facts yet. Answer the questions once and run auto-fill again.';
    if (submit.submitBlocker) message += ` Automatic submission paused: ${submit.submitBlocker}`;
  }
  if (submit.submitted) lastError = undefined;
  return persistResult({
    job, plan, existing, pageQuestions: fill.pageQuestions, filled: fill.filled, manual: fill.manual, url, now, chosen,
    ...(status ? { status } : {}), message, ...(lastError ? { lastError } : {}),
    submitted: submit.submitted, ...(submit.confirmationRef ? { confirmationRef: submit.confirmationRef } : {}),
  });
}

/** Plain-text report of one auto-apply pass for the chat tool. */
export function autoApplyReport(result: AutoApplyResult): string {
  const lines = [
    `Auto-apply pass for job ${result.jobId}: ${result.status}.`,
    result.url ? `Saved link: ${result.url}` : 'No link is saved.',
    `Filled fields: ${result.filled.length}${result.filled.length ? ` (${result.filled.slice(0, 10).map((row) => `${row.label} [${row.source}]`).join(', ')})` : ''}.`,
    result.questions.length
      ? `Questions saved together (${result.questions.length}):\n${result.questions.map(questionLine).join('\n')}`
      : 'No form questions are waiting.',
    result.manual.length ? `Needs your action in the browser: ${result.manual.map((item) => `${item.label} (${item.reason})`).join('; ')}` : '',
    result.submitted ? `Submitted with confirmation ${result.confirmationRef}.` : '',
    result.message,
    result.error ? `Note: ${result.error}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}

export type { SubmissionRecord, SubmissionRequest };

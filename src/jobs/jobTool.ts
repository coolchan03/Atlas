/** The chat tool for job applications: save a posting, move it through the stages, set a follow-up, list what is open. */
import type { ToolDefinition } from '../services/tools/types';
import { JOB_STAGES, followUpsDue, isOpen, jobLine, newJob, type Job, type JobStage } from './jobs';
import { MAX_JOBS, useJobs } from './jobStore';
import { JOB_FLOW_STEPS, advanceJobFlow, hasSubmissionEvidence, jobFlowSummary, type JobFlowStep } from './jobFlow';
import { useJobAssistant, latestSubmissionFor, type ApplicationDraft } from './assistant/assistantStore';
import { getJobAssistantDeps } from './jobAssistantRuntime';
import type { ApplicationPlan } from './assistant/applicationPlan';
import { buildCandidateProfile } from './assistant/applicationProfile';
import { buildApplicationRequest, buildDefaultApplicationDraft, planSummary } from './assistant/applicationRequest';
import { planJobApplication, prepareApplicationPacketForJob, saveBatchAnswersForJob } from './assistant/applicationWorkflow';
import { autoApplyJobInBrowser, autoApplyReport } from './applicationAutoApply';
import type { BatchQuestion } from './assistant/applicationPacket';
import { normalizeQuestion } from './assistant/applicationAnswers';
import { summarizePipeline, pipelineSummaryText } from './assistant/pipelineProjection';
import { parseSearchRequest, validateSavedSearch } from './assistant/searchFilters';
import { runSavedSearch } from './assistant/search';
import { applyDealBreakers, candidatesFromSearchRun, rankOpenings, verifyLeads } from './assistant/leads';
import { briefMarkdown, researchEmployer } from './assistant/research';
import { checkSubmissionReadiness, policyLabel } from './assistant/submissionChecks';
import { buildInterviewPack } from './assistant/interview';
import { resolveSubmissionPolicy } from './assistant/applicationEvidence';
import { useResumeFiles } from '../resume/resumeStore';
import { useAboutMe } from '../stores/aboutMeStore';
import { useJobPreferences } from './jobPreferences';
import type { EmployerBrief, SavedSearchFilters } from './assistant/searchTypes';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function planForTool(job: Job, app: ApplicationDraft, brief: EmployerBrief | undefined): ApplicationPlan {
  const now = Date.now();
  const state = useJobAssistant.getState();
  const resumeState = useResumeFiles.getState();
  return planJobApplication({
    job, app, brief,
    experiences: state.experiences, useOnceExperience: state.useOnceExperience,
    resumes: resumeState.files, defaultResumeId: resumeState.inUseId,
    about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences,
    bank: state.answerBank, now,
  });
}

async function searchJobsForTool(args: Record<string, unknown>): Promise<string> {
  const state = useJobAssistant.getState();
  const searchId = str(args.search_id);
  const request = str(args.request);
  let filters: SavedSearchFilters | undefined;
  if (searchId) filters = state.searches.find((item) => item.id === searchId);
  if (!filters && request) {
    filters = state.searches.find((item) => item.name.toLowerCase() === request.toLowerCase())
      ?? parseSearchRequest(request, { now: Date.now() });
    if (args.save !== false && args.save !== 'false') state.saveSearch(filters);
  }
  if (!filters) throw new Error('Missing required parameter: request (a job search request or a saved search name) or search_id.');
  const invalid = validateSavedSearch(filters);
  if (invalid.length) throw new Error(invalid.join(' '));
  const deps = getJobAssistantDeps();
  const now = deps.now ?? (() => Date.now());
  const run = await runSavedSearch(filters, { configured: deps.search, sources: state.catalog, now, live: deps.live });
  useJobAssistant.getState().setRun(run);
  const candidates = candidatesFromSearchRun(run, state.catalog);
  const history = state.submissions
    .filter((record) => record.submittedAt !== undefined || record.confirmationRef !== undefined)
    .map((record) => ({
      employer: record.employer, requisitionId: record.requisitionId, applicationUrl: record.snapshot?.applicationUrl,
      title: useJobs.getState().jobs.find((job) => job.id === record.jobId)?.title ?? '', submittedAt: record.submittedAt ?? record.updatedAt, confirmation: record.confirmationRef,
      versions: record.versions as unknown as Record<string, unknown>,
    }));
  const verified = await verifyLeads(candidates, { checkPosting: deps.checkPosting, submissions: history, catalog: state.catalog, now });
  const resumeState = useResumeFiles.getState();
  const chosen = resumeState.files.find((file) => file.id === resumeState.inUseId) ?? resumeState.files[0];
  const about = useAboutMe.getState().about;
  const profile = buildCandidateProfile({
    filters, experiences: state.experiences, resumeText: chosen?.text ?? '', profileText: [about.work, about.notes, about.interests].filter(Boolean).join('\n'),
  });
  const ranked = rankOpenings(verified.openings, profile);
  const { passed, failed } = applyDealBreakers(ranked, filters, now());
  useJobAssistant.getState().setResult(filters.id, { run, verified, ranked: passed, failed, savedAt: now() });
  const lines = [
    `Saved search: ${filters.name} (${filters.id}).`,
    `Search provider used: ${run.providerUsed.label} (${run.providerUsed.mode}); status ${run.status}; ${run.liveExecution === 'live' ? 'live run' : 'local or unverified run'}; ${run.queries.length} queries at ${new Date(run.ranAt).toISOString()}.`,
    ...run.notes,
    ...(run.browserLinks.length ? [`Browser fallback links: ${run.browserLinks.slice(0, 3).map((link) => link.url).join(' ')}`] : []),
    `Leads: ${passed.length} ready${failed.length ? `, ${failed.length} blocked by hard limits` : ''}, ${verified.merges.length} duplicates merged, ${verified.skipped.length} skipped. A search result is a lead only until the employer page confirms it.`,
    ...passed.slice(0, 5).map((opening) => `- ${opening.title} at ${opening.employer} [${opening.status}] ${opening.location ?? 'location unknown'}; ${opening.ranking?.matched.length ? `matched: ${opening.ranking.matched.join(', ')}` : 'no matched qualifications'}; gaps: ${opening.ranking?.gaps.join(', ') || 'none listed'}; ${opening.applicationUrl ?? opening.sources[0]?.url ?? 'no link'}`),
    ...(verified.fuzzy.length ? [`Possible duplicates for review: ${verified.fuzzy.map((item) => item.reason).join(' ')}`] : []),
  ];
  return lines.join('\n');
}

async function researchEmployerForTool(job: Job): Promise<string> {
  const deps = getJobAssistantDeps();
  const state = useJobAssistant.getState();
  const link = job.applicationUrl ?? job.link;
  const resumeState = useResumeFiles.getState();
  const chosen = resumeState.files.find((file) => file.id === resumeState.inUseId) ?? resumeState.files[0];
  const candidateExperiences = state.experiences.map((entry) => [entry.situation, entry.personalActions[0], entry.result].filter(Boolean).join(' ').slice(0, 400)).filter(Boolean).slice(0, 6);
  const brief = await researchEmployer({
    employer: job.company, title: job.title, ...(job.location ? { location: job.location } : {}),
    postingText: job.posting, ...(link ? { postingUrl: link } : {}),
    responsibilities: job.posting.split(/\r?\n/).map((line) => line.replace(/^[-*•·\d.)]+\s*/, '').trim()).filter((line) => line.length >= 12).slice(0, 6),
    candidateExperiences, privateTexts: [chosen?.text ?? '', ...state.experiences.map((entry) => entry.situation)].filter((text) => text.trim().length > 12),
  }, {
    search: deps.search ? (query: string) => deps.search!.search(query) : async () => { throw new Error('No search provider is configured.'); },
    fetchPage: deps.fetchPage ?? (async (url: string) => { throw new Error(`The page reader is not ready for ${url}.`); }),
    now: deps.now, live: deps.live,
  });
  useJobAssistant.getState().setBrief(job.id, brief);
  return briefMarkdown(brief);
}

function prepareApplicationForTool(job: Job): string {
  const state = useJobAssistant.getState();
  const app = state.applications[job.id] ?? {};
  const brief = state.briefs[job.id];
  const now = Date.now();
  const policy = resolveSubmissionPolicy(app.policy);
  const plan = planForTool(job, app, brief);
  const draft = app.draft ?? buildDefaultApplicationDraft(plan, job);
  const request = buildApplicationRequest({
    job, app, plan, policy, draft, authorization: state.authorizations[job.id],
    resumes: useResumeFiles.getState().files, defaultResumeId: useResumeFiles.getState().inUseId, now,
  });
  const check = checkSubmissionReadiness({ request, history: state.submissions.filter((record) => record.jobId === job.id), now });
  const latest = latestSubmissionFor(state.submissions, job.id);
  const packet = prepareApplicationPacketForJob(job, { now });
  const questionLines = packet.questions.map((question) => `${question.key} | ${question.label} | ${question.question}`);
  return [
    `Application assistant for ${job.title} at ${job.company}. Policy: ${policyLabel(policy)} (default is Prepare).`,
    planSummary(plan),
    plan.blocking.length ? `Waiting on you: ${plan.blocking.map((field) => `${field.label}: ${field.question ?? field.reason ?? field.status}`).join(' ')}` : 'No field is waiting on you.',
    app.approval ? `Exact submission approved at ${new Date(app.approval.approvedAt).toISOString()}.` : 'Not approved yet.',
    `Next safe action: ${check.action}. ${check.blockers.length ? check.blockers.map((item) => item.message).join(' ') : 'All submission checks pass.'}`,
    'Atlantis never sends an application without an explicit site adapter and the chosen policy. Auto-fill opens the saved link and fills known fields; uploads, signatures, disclosures and any submit need the person unless authorized automatic submission passes every check.',
    latest ? `Latest attempt: ${latest.status}${latest.confirmationRef ? `, confirmation ${latest.confirmationRef}` : ''}.` : '',
    packet.url ? `Posting link saved with the packet: ${packet.url}` : 'No posting link is saved yet.',
    questionLines.length
      ? `All questions saved together (answer once in the next message or in Jobs):\n${questionLines.join('\n')}`
      : 'All form questions are answered. Run auto_apply or Auto-fill in browser to fill the page.',
  ].filter(Boolean).join('\n');
}

function parseAnswersInput(raw: unknown): Array<{ key?: string; question?: string; label?: string; fieldId?: string; answer: string }> {
  const parseJson = (text: string): unknown => {
    try { return JSON.parse(text); } catch { return undefined; }
  };
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      const row = (item ?? {}) as Record<string, unknown>;
      return {
        ...(str(row.key) ? { key: str(row.key) } : {}), ...(str(row.question) ? { question: str(row.question) } : {}),
        ...(str(row.label) ? { label: str(row.label) } : {}), ...(str(row.fieldId) ? { fieldId: str(row.fieldId) } : {}),
        answer: str(row.answer),
      };
    }).filter((item) => item.answer);
  }
  if (typeof raw === 'string') {
    const parsed = parseJson(raw);
    if (parsed !== undefined) return parseAnswersInput(parsed);
    return [];
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>).map(([key, value]) => {
      if (value && typeof value === 'object') {
        const row = value as Record<string, unknown>;
        return { key, answer: str(row.answer ?? row.value), ...(str(row.question) ? { question: str(row.question) } : {}) };
      }
      return { key, answer: str(value) };
    }).filter((item) => item.answer);
  }
  return [];
}

// eslint-disable-next-line complexity -- matches each batch answer by key, field, question or label
function answerQuestionsForTool(job: Job, args: Record<string, unknown>): string {
  const packet = prepareApplicationPacketForJob(job);
  const submitted = parseAnswersInput(args.answers);
  if (!submitted.length) return 'No answers were given. Send answers as JSON: {"question key": "your answer"} or a list of {key, answer}.';
  const questions: BatchQuestion[] = packet.questions.length ? packet.questions : [];
  const answerMap: Record<string, string> = {};
  const unmatched: string[] = [];
  for (const item of submitted) {
    const itemKey = item.key ?? '';
    const normalizedKey = normalizeQuestion(itemKey);
    const itemQuestion = normalizeQuestion(item.question ?? itemKey);
    const itemLabel = normalizeQuestion(item.label ?? itemKey);
    const match = (itemKey ? questions.find((question) => question.key === itemKey) : undefined)
      ?? (item.fieldId ? questions.find((question) => question.fieldId === item.fieldId) : undefined)
      ?? (itemQuestion ? questions.find((question) => normalizeQuestion(question.question) === itemQuestion) : undefined)
      ?? (itemLabel ? questions.find((question) => normalizeQuestion(question.label) === itemLabel) : undefined)
      ?? (itemKey ? questions.find((question) => normalizeQuestion(question.key) === normalizedKey) : undefined)
      ?? (itemKey.length > 2 ? questions.find((question) => question.key.endsWith(itemKey)) : undefined);
    if (!match) { unmatched.push(item.key ?? item.question ?? item.label ?? 'answer'); continue; }
    answerMap[match.key] = item.answer;
  }
  if (!Object.keys(answerMap).length) {
    return `No answer matched an open question. Send one of these keys: ${questions.map((question) => question.key).join(', ') || '(none open)'}.`;
  }
  const outcome = saveBatchAnswersForJob(job.id, answerMap, { questions });
  const remaining = outcome.packet?.questions ?? [];
  const lines = [
    `Saved ${outcome.saved} answer${outcome.saved === 1 ? '' : 's'} for ${job.title} at ${job.company}. They are reused for future applications and fitted to each field limit.`,
    unmatched.length ? `Not matched: ${unmatched.join(', ')}.` : '',
    remaining.length ? `Still open (${remaining.length}):\n${remaining.map((question) => `${question.key} | ${question.label} | ${question.question}`).join('\n')}` : 'No questions are still open. Run auto_apply or Auto-fill in browser to fill the page.',
    outcome.refinedResume ? 'A refined resume addition from the factual answers is saved in the job packet.' : '',
  ];
  return lines.filter(Boolean).join('\n');
}

function interviewPrepForTool(job: Job): string {
  const state = useJobAssistant.getState();
  const prep = state.applications[job.id]?.interviewPrep;
  if (!prep) return `Interview preparation is not open for ${job.title} at ${job.company}. Record a confirmed submission in Jobs, then open interview prep.`;
  const pack = buildInterviewPack(prep, { postedPay: job.pay?.raw });
  return [
    `Interview pack for ${job.title} at ${job.company}. Uses the exact submitted application (${pack.usesSubmission.confirmationRef}, resume ${pack.usesSubmission.resumeVersion}).`,
    ...pack.notices,
    pack.companyBriefing,
    'Likely questions:',
    ...pack.likelyQuestions.map((item) => `- ${item.question}${item.evidenceAnswer ? ` | submitted answer: ${item.evidenceAnswer}` : ''}`),
    `Technical practice: ${pack.technicalPractice.map((item) => item.prompt).join(' ')}`,
    `Questions for the interviewer: ${pack.questionsForInterviewer.join(' ')}`,
    `Salary notes: ${pack.salaryNotes.note} ${pack.salaryNotes.suggestedQuestion}`,
    `Thank-you draft (not sent):\n${pack.thankYouDraft}`,
    pack.sending.note,
  ].filter(Boolean).join('\n');
}

function pipelineForTool(): string {
  const jobs = useJobs.getState().jobs;
  const state = useJobAssistant.getState();
  const summary = summarizePipeline({ jobs, submissions: state.submissions, applications: state.applications }, Date.now());
  return pipelineSummaryText(summary);
}
const when = (v: unknown): number | undefined => {
  const m = str(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d.getTime() : undefined;
};

/** A local date and time, e.g. 2026-12-18T14:00 (seconds optional). */
const whenDateTime = (v: unknown): number | undefined => {
  const m = str(v).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return undefined;
  const [year, month, day, hour, minute, second] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  const d = new Date(year, month - 1, day, hour, minute, second);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day ? d.getTime() : undefined;
};

/** The one job whose company or title contains the words given, or null when none or several match. */
export function findJob(jobs: Job[], name: string): Job | null {
  const n = name.toLowerCase();
  const exact = jobs.filter((j) => j.id === name || j.company.toLowerCase() === n);
  if (exact.length === 1) return exact[0];
  const hits = jobs.filter((j) => `${j.title} at ${j.company}`.toLowerCase().includes(n));
  return hits.length === 1 ? hits[0] : null;
}

function jobAction(action: string, args: Record<string, unknown>, job: Job): string {
  const store = useJobs.getState();
  if (action === 'flow') return jobFlowSummary(job);
  if (action === 'application_step') {
    const step = str(args.step) as JobFlowStep;
    if (!JOB_FLOW_STEPS.some((item) => item.id === step)) throw new Error(`step must be one of ${JOB_FLOW_STEPS.map((item) => item.id).join(', ')}`);
    const outcome = advanceJobFlow(job, step, { note: str(args.note), confirmation: str(args.confirmation) });
    if (outcome.ok) store.update(job.id, {
      application: outcome.job.application, stage: outcome.job.stage, appliedAt: outcome.job.appliedAt, followUpAt: outcome.job.followUpAt,
    });
    return outcome.message;
  }
  if (action === 'stage') {
    const stage = str(args.stage).toLowerCase() as JobStage;
    if (!JOB_STAGES.some((s) => s.id === stage)) throw new Error(`stage must be one of ${JOB_STAGES.map((s) => s.id).join(', ')}`);
    if (stage === 'applied' && !hasSubmissionEvidence(job)) {
      throw new Error('Moving to applied needs a recorded submission with a real confirmation identifier. After the person submits in the browser, use application_step with step submitted and the confirmation from the site. Automatic submission is allowed only through auto_apply with explicit standing authorization, accepted site rules and a passed readiness check.');
    }
    store.stage(job.id, stage);
    return `Moved ${job.title} at ${job.company} to ${stage}.`;
  }
  if (action === 'follow_up') {
    const at = when(args.date);
    if (at === undefined) throw new Error('date must be YYYY-MM-DD');
    store.update(job.id, { followUpAt: at });
    return `Follow-up for ${job.company} set for ${args.date}.`;
  }
  if (action === 'interview') {
    const at = whenDateTime(args.date);
    if (at === undefined) throw new Error('date must be a date and time, e.g. 2026-12-18T14:00');
    store.update(job.id, { interviewAt: at, stage: 'interview' });
    return `Interview with ${job.company} saved. A reminder comes that morning.`;
  }
  if (action === 'note') {
    if (!str(args.note).trim()) throw new Error('Say what to note.');
    store.update(job.id, { notes: `${job.notes}\n${str(args.note)}`.trim().slice(0, 4000) }); return `Note added to ${job.company}.`;
  }
  if (action === 'show') return [
    jobLine(job), jobFlowSummary(job), job.link ? `Link: ${job.link}` : '', job.notes,
    job.coverLetter ? `Cover letter:\n${job.coverLetter}` : '',
    job.companyBrief ? `Company brief:\n${job.companyBrief}` : '',
    `Posting:\n${job.posting.slice(0, 3000)}`,
  ].filter(Boolean).join('\n\n');
  throw new Error(`Unknown action: ${action}`);
}

// eslint-disable-next-line complexity -- one entry point dispatches every job action
export async function runJobTool(args: Record<string, unknown>): Promise<string> {
  const action = str(args.action) || 'list';
  const { jobs } = useJobs.getState();
  if (action === 'list') return jobs.filter(isOpen).map((j) => jobLine(j)).join('\n') || 'No open applications saved.';
  if (action === 'due') return followUpsDue(jobs).map((j) => `Follow up with ${j.company} (${j.title})`).join('\n') || 'No follow-ups are due.';
  if (action === 'add') {
    const posting = str(args.posting);
    if (!posting) throw new Error('Missing required parameter: posting');
    const job = newJob({ posting, company: str(args.company), title: str(args.title), link: str(args.link) });
    if (!useJobs.getState().add(job)) return `The list is full (${MAX_JOBS} jobs). Remove some first.`;
    const packet = prepareApplicationPacketForJob(job);
    return `Saved ${job.title} at ${job.company}. ${packet.questions.length ? `${packet.questions.length} application question${packet.questions.length === 1 ? '' : 's'} saved together; open Job applications to answer them once.` : 'Open Job applications to research the company, tailor the resume and write the cover letter.'}`;
  }
  if (action === 'search_jobs') return searchJobsForTool(args);
  if (action === 'pipeline_summary') return pipelineForTool();
  const name = str(args.job);
  if (!name) throw new Error('Missing required parameter: job');
  const found = findJob(jobs, name);
  if (!found) return `No single saved job matches "${name}". Use list to see them.`;
  if (action === 'research_employer') return researchEmployerForTool(found);
  if (action === 'prepare_application') return prepareApplicationForTool(found);
  if (action === 'save_answers') return answerQuestionsForTool(found, args);
  if (action === 'auto_apply') {
    // Submission is opt-in: only an explicit true allows the final Submit. Omitted, false or any other value fills only.
    const submitAllowed = args.submit === true || args.submit === 'true';
    const result = await autoApplyJobInBrowser(found, { submitAuthorized: submitAllowed });
    return autoApplyReport(result);
  }
  if (action === 'interview_prep') return interviewPrepForTool(found);
  return jobAction(action, args, found);
}

export const JOB_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'job_applications', name: 'job_applications', displayName: 'Job applications', icon: 'briefcase',
    description: 'The person\'s job applications and job search assistant. Collecting and tracking is separate from applying: this tool saves postings, runs saved job searches, researches an employer, prepares application answers and tracks stages. Actions: add (posting text, company, title, link), list (open ones), due (follow-ups due), show (job, includes the application flow), stage (job, stage: saved, interview, offer, rejected, withdrawn; applied is refused unless application_step submitted already recorded a real confirmation identifier), flow (job: show the preparation steps), application_step (job, step: resume_tailored, cover_letter_ready, reviewed, approved or submitted; note or confirmation as needed), follow_up (job, date YYYY-MM-DD), interview (job, date and time), note (job, note), search_jobs (request or search_id: builds separate queries, runs the configured provider or Google browser links, records the source and time, verifies and ranks leads; a result is a lead only), research_employer (job: employer brief with sources, three priorities and unknowns), prepare_application (job: policy, planned fields, blockers, all open questions saved together with the link, and next safe action; default Prepare sends nothing), auto_apply (job: opens the saved posting link in the Atlantis browser, fills every known field from the resume, profile, research and reusable saved answers, then saves any missing form or page questions together; submission is opt-in: submit must be the explicit value true; omitted or false fills only and never presses submit. Presses the final Submit only under explicit authorized_automatic policy with active standing authorization, accepted site rules, a passed readiness check and a real confirmation reference from the page), save_answers (job, answers: JSON object mapping question key to answer or list of {key, answer}; saves the batch once, refines long answers for field limits and reuses them in future applications and resumes), interview_prep (job: pack built from the exact submitted application), pipeline_summary (states, reminders, counts and confirmed-only rates). job is the company name or words from the title. Step rules: reviewed needs resume_tailored and cover_letter_ready and a note; approved needs reviewed; submitted needs approved and a real confirmation identifier from the site (not a placeholder), and then marks the job applied. Atlantis fills all known facts first and asks all missing questions at once. It never invents answers, never fills passwords, uploads, signatures, attestations or sensitive disclosures, and never marks an application submitted without a real site confirmation. Automatic submission happens only with explicit authorized_automatic policy, standing authorization, accepted site rules and a page with a submit control; otherwise the person reviews and submits in the browser and records the confirmation. Stays on this device.',
    parameters: {
      action: { type: 'string', description: 'add, list, due, show, flow, application_step, stage, follow_up, interview, note, search_jobs, research_employer, prepare_application, auto_apply, save_answers, interview_prep or pipeline_summary (default list)' },
      answers: { type: 'string', description: 'For save_answers: JSON object mapping question key to answer, or a list of {key, answer}' },
      submit: { type: 'string', description: 'For auto_apply: must be explicitly "true" to press the final Submit. Omitted, "false" or any other value fills the form only and never presses submit.', enum: ['true', 'false'] },
      request: { type: 'string', description: 'For search_jobs: a plain-language job search request or the name of a saved search' },
      search_id: { type: 'string', description: 'For search_jobs: the id of a saved search' },
      step: { type: 'string', description: 'For application_step: resume_tailored, cover_letter_ready, reviewed, approved or submitted' },
      confirmation: { type: 'string', description: 'For application_step submitted: the real confirmation identifier or reference from the site (not a placeholder)' },
      job: { type: 'string', description: 'The company or job title' },
      posting: { type: 'string', description: 'The job posting text, for add' },
      company: { type: 'string', description: 'Company, for add' },
      title: { type: 'string', description: 'Job title, for add' },
      link: { type: 'string', description: 'Link to the posting, for add' },
      stage: { type: 'string', description: 'New stage, for stage' },
      date: { type: 'string', description: 'Date for follow_up or interview' },
      note: { type: 'string', description: 'Text for note' },
    },
  },
];

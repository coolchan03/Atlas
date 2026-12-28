/**
 * Application preparation and submission control for one job:
 * four policies (Prepare is the default), planned fields from confirmed facts, an editable draft with exact
 * approval, persistent duplicate checks, saved progress on pauses, "Submission unconfirmed" on timeouts,
 * and immediate pause and revocation for standing authorization. No site submission adapter is present by
 * default, so the app never sends an application by itself.
 */
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useAboutMe } from '../stores/aboutMeStore';
import { useResumeFiles } from '../resume/resumeStore';
import { useJobs } from './jobStore';
import { useJobPreferences } from './jobPreferences';
import { useJobAssistant, latestSubmissionFor, type ApplicationDraft } from './assistant/assistantStore';
import { getJobAssistantDeps } from './jobAssistantRuntime';
import { createAssistantStyles } from './assistantUi';
import { buildApplicationRequest, approvalForRequest, buildDefaultApplicationDraft } from './assistant/applicationRequest';
import { buildApplicationProfile } from './assistant/applicationProfile';
import {
  AutomaticSection, ConfirmationSection, DraftSection, PlanSection, PolicyPicker, SubmissionHistorySection,
} from './JobApplicationSections';
import { resolveSubmissionPolicy, type SubmissionPolicy } from './assistant/applicationEvidence';
import { APPLICATION_FORM_FIELDS, planApplicationFields, type ApplicationPlan } from './assistant/applicationPlan';
import { checkSubmissionReadiness, isRealConfirmationRef } from './assistant/submissionChecks';
import { beginSubmission, executeSubmission, reconcileSubmission } from './assistant/submission';
import type { SubmissionAdapter, SubmissionRecord, SubmissionRequest } from './assistant/submissionTypes';
import type { StandingAuthorization } from './assistant/submissionTypes';
import type { EmployerBrief } from './assistant/searchTypes';
import type { AboutMe } from '../stores/aboutMeStore';
import type { JobPreferences } from './jobPreferences';
import type { ResumeFile } from '../resume/resumeStore';
import type { Job } from './jobs';

const human = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

function planWithOverrides(plan: ApplicationPlan, overrides: Record<string, string>): ApplicationPlan {
  if (!Object.keys(overrides).length) return plan;
  const fields = plan.fields.map((field) => (overrides[field.id] !== undefined
    ? { ...field, status: 'fill' as const, value: overrides[field.id], notes: ['Typed by the person for this job.'] }
    : field));
  const blocking = fields.filter((field) => field.status === 'ask' || field.status === 'pause');
  return {
    ...plan, fields, blocking,
    completed: { ...plan.completed, ...overrides }, progress: { ...plan.progress, ...overrides },
    paused: fields.some((field) => field.status === 'pause'),
    readyForReview: blocking.length === 0,
  };
}

interface ModelInput {
  job: Job;
  app: ApplicationDraft;
  brief?: EmployerBrief;
  authorization?: StandingAuthorization;
  submissions: SubmissionRecord[];
  experiences: ReturnType<typeof useJobAssistant.getState>['experiences'];
  useOnceExperience?: ReturnType<typeof useJobAssistant.getState>['useOnceExperience'];
  resumes: ResumeFile[];
  defaultResumeId: string | null;
  about: AboutMe;
  preferences: JobPreferences;
  now: number;
}

interface ApplicationModel {
  policy: SubmissionPolicy;
  plan: ApplicationPlan;
  request: SubmissionRequest;
  check: ReturnType<typeof checkSubmissionReadiness>;
  latest?: SubmissionRecord;
  approvalCurrent: boolean;
  askFields: ApplicationPlan['fields'];
  goalPlaceholder: string;
}

function whyCompanyFor(brief: EmployerBrief | undefined, app: ApplicationDraft, experiences: ModelInput['experiences']) {
  const verifiedFact = brief?.facts.find((fact) => fact.kind !== 'inferred');
  const example = experiences.find((entry) => entry.result.trim() || entry.situation.trim());
  if (!verifiedFact || !app.whyGoal?.trim() || !example) return undefined;
  return {
    verifiedFact: verifiedFact.text,
    ...(verifiedFact.sourceUrl ? { sourceUrl: verifiedFact.sourceUrl } : {}),
    goal: app.whyGoal.trim(),
    example: example.result.trim() || example.situation.trim(),
  };
}

function planForModel(input: ModelInput): ApplicationPlan {
  const { job, app, brief } = input;
  const chosen = input.resumes.find((resume) => resume.id === job.resumeId)
    ?? input.resumes.find((resume) => resume.id === input.defaultResumeId) ?? input.resumes[0];
  const profile = buildApplicationProfile({ about: input.about, resumeText: chosen?.text ?? '', minimumPay: input.preferences.minimumPay });
  const experiences = [...input.experiences, ...(input.useOnceExperience ? [input.useOnceExperience] : [])];
  const whyCompany = whyCompanyFor(brief, app, experiences);
  const researchFacts = brief?.facts.map((fact) => ({
    claim: fact.text,
    kind: fact.kind === 'employer-claim' ? 'employer_claim' as const : fact.kind === 'third-party-report' ? 'third_party' as const : 'inferred' as const,
    ...(fact.sourceUrl ? { url: fact.sourceUrl } : {}),
    date: new Date(fact.retrievedAt).toISOString().slice(0, 10),
  }));
  const base = planApplicationFields({
    form: APPLICATION_FORM_FIELDS, profile,
    job: { employer: job.company, title: job.title, posting: job.posting, ...(job.requisitionId ? { requisitionId: job.requisitionId } : {}) },
    ...(researchFacts ? { employerResearch: { facts: researchFacts } } : {}),
    ...(whyCompany ? { whyCompany } : {}),
    behavioralAnswers: app.behavioral?.form ? { behavioral: app.behavioral.form } : {},
    ...(job.pay ? { pay: { posted: job.pay.raw ?? `${job.pay.currency ?? '$'}${job.pay.min ?? ''}` } } : {}),
    preserveProgress: app.planProgress, now: input.now,
  });
  return planWithOverrides(base, app.fieldAnswers ?? {});
}

function modelFor(input: ModelInput): ApplicationModel {
  const { job, app } = input;
  const policy = resolveSubmissionPolicy(app.policy);
  const plan = planForModel(input);
  const request = buildApplicationRequest({
    job, app, plan, authorization: input.authorization, resumes: input.resumes,
    defaultResumeId: input.defaultResumeId, now: input.now,
  });
  const check = checkSubmissionReadiness({ request, history: input.submissions, now: input.now });
  const verifiedFact = input.brief?.facts.find((fact) => fact.kind !== 'inferred');
  return {
    policy, plan, request, check,
    latest: latestSubmissionFor(input.submissions, job.id),
    approvalCurrent: !!app.approvedDraft && app.approvedDraft === (app.draft ?? ''),
    askFields: plan.fields.filter((field) => field.status === 'ask'),
    goalPlaceholder: verifiedFact ? `Connect "${verifiedFact.text.slice(0, 60)}" to your goal and a real example` : 'Run employer research with sources first',
  };
}

export const JobApplicationCard: React.FC<{ job: Job }> = ({ job }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const storedJob = useJobs((s) => s.jobs.find((item) => item.id === job.id) ?? job);
  const app = useJobAssistant((s) => s.applications[job.id]) ?? {};
  const brief = useJobAssistant((s) => s.briefs[job.id]);
  const authorization = useJobAssistant((s) => s.authorizations[job.id]);
  const allSubmissions = useJobAssistant((s) => s.submissions);
  const experiences = useJobAssistant((s) => s.experiences);
  const useOnceExperience = useJobAssistant((s) => s.useOnceExperience);
  const resumes = useResumeFiles((s) => s.files);
  const defaultResumeId = useResumeFiles((s) => s.inUseId);
  const about = useAboutMe((s) => s.about);
  const preferences = useJobPreferences((s) => s.preferences);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submissions = allSubmissions.filter((record) => record.jobId === job.id);
  const model = modelFor({
    job: storedJob, app, brief, authorization, submissions, experiences, useOnceExperience, resumes, defaultResumeId, about, preferences, now: Date.now(),
  });
  const adapterAvailable = !!getJobAssistantDeps().submission;

  const updateApp = (patch: Partial<ApplicationDraft>) => {
    setError(null);
    useJobAssistant.getState().setApplication(job.id, patch);
  };
  const requestFor = (input: { policy: SubmissionPolicy; at: number; draft: string; approvedDraft?: string; approval?: ApplicationDraft['approval'] }): SubmissionRequest => buildApplicationRequest({
    job: storedJob, app, plan: model.plan, authorization, resumes, defaultResumeId, now: input.at,
    policy: input.policy, draft: input.draft, approvedDraft: input.approvedDraft, approval: input.approval,
  });
  const buildDraft = () => {
    updateApp({ draft: buildDefaultApplicationDraft(model.plan, storedJob), planProgress: model.plan.progress });
    setMessage('Draft built from the planned fields and cover letter. Edit it, then approve the exact submission.');
  };
  const saveProgress = () => {
    updateApp({ planProgress: model.plan.progress, fieldAnswers: app.fieldAnswers });
    setMessage('Progress saved. Completed fields stay when you resume.');
  };
  const approve = () => {
    const draft = app.draft ?? '';
    if (!draft.trim()) { setError('Build or type the application draft before you approve it.'); return; }
    const approval = approvalForRequest(requestFor({ policy: model.policy, at: Date.now(), draft, approvedDraft: draft }), Date.now());
    useJobAssistant.getState().setApplication(job.id, { approvedDraft: draft, approvedAt: approval.approvedAt, approval, planProgress: model.plan.progress });
    setError(null);
    setMessage('Exact submission approved: employer, requisition, files, answers and export text. Any later change needs a new approval.');
  };
  const manualAdapter = (ref: string): SubmissionAdapter => ({
    submit: async () => ({ outcome: 'confirmed', confirmationRef: ref }),
    reconcile: async () => ({ found: true, confirmationRef: ref }),
  });
  const runAttempt = async (request: SubmissionRequest, adapter: SubmissionAdapter, at: number): Promise<SubmissionRecord | null> => {
    const begun = beginSubmission({ request, history: submissions, now: at });
    if (begun.record.status !== 'submitting') {
      useJobAssistant.getState().addSubmission(begun.record);
      setError(begun.check.blockers.map((item) => item.message).join(' ') || 'Not ready to send.');
      setMessage('Paused. Nothing was sent. Completed fields are saved; answer the blockers and try again.');
      return null;
    }
    const executed = await executeSubmission({ record: begun.record, request, adapter, now: at + 1 });
    useJobAssistant.getState().addSubmission(executed.record);
    return executed.record;
  };
  const recordManual = async () => {
    if (busy) return;
    const ref = confirmation.trim();
    if (!isRealConfirmationRef(ref)) { setError('Enter the real confirmation reference from the site (at least 3 characters; no placeholders).'); return; }
    if (model.policy !== 'assisted_application' && model.policy !== 'authorized_automatic') {
      setError('Choose Assisted application to fill and prepare the exact submission, then send it in the browser yourself.'); return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const at = Date.now();
      const record = await runAttempt(requestFor({ policy: 'assisted_application', at, draft: app.draft ?? '', approvedDraft: app.approvedDraft, approval: app.approval }), manualAdapter(ref), at);
      if (record?.status === 'submitted' && record.confirmationRef) {
        setMessage(`Submission recorded with confirmation ${record.confirmationRef}. Atlantis did not send it: you sent it in the browser and gave this reference.`);
        setConfirmation('');
      } else if (record) {
        setError('Submission unconfirmed. Inspect the portal and reconcile before any retry.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The submission could not be recorded.');
    } finally {
      setBusy(false);
    }
  };
  const sendAutomatic = async () => {
    if (busy) return;
    const deps = getJobAssistantDeps();
    if (!deps.submission) {
      setError('No automatic site adapter is configured in this build. Nothing was sent. Use Assisted application and send it in the browser yourself.'); return;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const at = Date.now();
      const record = await runAttempt(requestFor({ policy: 'authorized_automatic', at, draft: app.draft ?? '', approvedDraft: app.approvedDraft, approval: app.approval }), deps.submission, at);
      if (record?.status === 'submitted' && record.confirmationRef) {
        setMessage(`Submission confirmed with reference ${record.confirmationRef} under standing authorization.`);
      } else if (record?.status === 'unconfirmed') {
        setMessage('Submission unconfirmed. Check the portal and reconcile; Atlantis will not send it again.');
      } else if (record) {
        setError(record.blockers.map((item) => item.message).join(' ') || 'The site paused or rejected this attempt.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The automatic submission did not run.');
    } finally {
      setBusy(false);
    }
  };
  const reconcile = async (manual: boolean) => {
    const latest = model.latest;
    if (!latest || busy) return;
    let adapter: SubmissionAdapter = { submit: async () => ({ outcome: 'unknown' as const }), reconcile: async () => ({ found: false as const }) };
    if (manual) {
      const ref = confirmation.trim();
      if (!isRealConfirmationRef(ref)) { setError('Enter the real confirmation reference from the portal first.'); return; }
      adapter = manualAdapter(ref);
    } else {
      adapter = getJobAssistantDeps().submission ?? adapter;
    }
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await reconcileSubmission({ record: latest, request: latest.snapshot, adapter, now: Date.now() });
      useJobAssistant.getState().addSubmission(result.record);
      if (result.action === 'submitted' && result.record.confirmationRef) {
        setMessage(`Reconciled with the portal: submission confirmed with reference ${result.record.confirmationRef}.`);
      } else {
        setMessage('Reconcile found no confirmation. Inspect the portal; Atlantis will not send it again.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Reconcile did not complete.');
    } finally {
      setBusy(false);
    }
  };
  const grantAuthorization = () => {
    useJobAssistant.getState().setAuthorization(job.id, {
      explicit: true, grantedAt: Date.now(), siteRulesAccepted: app.authSiteRulesAccepted === true,
      limits: {
        employers: [storedJob.company], roles: [storedJob.title],
        ...(storedJob.location ? { locations: [storedJob.location] } : {}),
        maxPerDay: 1, maxTotal: 5, allowUploads: false,
      },
    });
    setError(null);
    setMessage('Standing authorization granted for this employer and role, with one submission per day and five in total. Revoke it at any time.');
  };
  const revokeAuthorization = () => {
    if (authorization) useJobAssistant.getState().setAuthorization(job.id, { ...authorization, revokedAt: Date.now() });
    setError(null);
    setMessage('Automatic submission revoked. Nothing will be sent.');
  };
  const toggleFlag = (field: 'signed' | 'disclosuresAnswered' | 'siteRulesAllowAutomatic') => updateApp({ [field]: !app[field] });
  const showConfirmation = model.policy === 'assisted_application' || model.policy === 'authorized_automatic';
  const manualDisabled = model.policy === 'authorized_automatic' && adapterAvailable;

  return (
    <View style={styles.card} testID="job-application-assistant">
      <Text style={styles.title}>Application preparation and submission control</Text>
      <Text style={styles.hint}>Default is Prepare: Atlantis drafts and checks, and sends nothing. You choose the policy per job. The submission record needs exact approval, matching files and answers, and a real confirmation reference.</Text>
      <Text style={styles.label}>Requisition ID (verified from the posting)</Text>
      <TextInput value={storedJob.requisitionId ?? ''} onChangeText={(value) => useJobs.getState().update(job.id, { requisitionId: value.trim() })} style={styles.input} placeholder="For example REQ-42" autoCapitalize="characters" testID="job-app-requisition" />
      <PolicyPicker policy={model.policy} onChange={(policy) => updateApp({ policy })} />
      <PlanSection plan={model.plan} askFields={model.askFields} fieldAnswers={app.fieldAnswers ?? {}} goal={app.whyGoal ?? ''} goalPlaceholder={model.goalPlaceholder}
        onFieldAnswer={(id, value) => updateApp({ fieldAnswers: { ...(app.fieldAnswers ?? {}), [id]: value } })} onGoal={(value) => updateApp({ whyGoal: value })} />
      <DraftSection app={app} policy={model.policy} approvalCurrent={model.approvalCurrent} busy={busy} onDraft={(value) => updateApp({ draft: value })}
        onBuild={buildDraft} onSaveProgress={saveProgress} onApprove={approve} onToggle={toggleFlag} />
      <Text style={styles.body} testID="job-app-check-action">Next safe action: {human(model.check.action.replace(/_/g, ' '))}.</Text>
      <Text style={styles.hint} testID="job-app-check-blockers">{model.check.blockers.length ? model.check.blockers.map((item) => item.message).join(' ') : 'All submission checks pass.'}</Text>
      {model.policy === 'authorized_automatic' ? (
        <AutomaticSection authorization={authorization} siteRulesAccepted={!!app.authSiteRulesAccepted} adapterAvailable={adapterAvailable} ready={model.check.ready} busy={busy}
          onToggleSiteRules={() => updateApp({ authSiteRulesAccepted: !app.authSiteRulesAccepted })} onGrant={grantAuthorization} onRevoke={revokeAuthorization} onSend={() => { void sendAutomatic(); }} />
      ) : null}
      {showConfirmation ? (
        <ConfirmationSection confirmation={confirmation} busy={busy} disabled={manualDisabled} onChange={setConfirmation} onRecord={() => { void recordManual(); }} />
      ) : null}
      {model.latest ? (
        <SubmissionHistorySection latest={model.latest} busy={busy} canConfirmManually={!!confirmation.trim()}
          onReconcile={() => { void reconcile(false); }} onReconcileManual={() => { void reconcile(true); }} />
      ) : null}
      {error ? <Text style={styles.error} testID="job-app-error">{error}</Text> : null}
      {message ? <Text style={styles.ok} testID="job-app-message">{message}</Text> : null}
    </View>
  );
};

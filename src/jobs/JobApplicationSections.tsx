/** Presentational sections of the job application assistant card. */
import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import { createAssistantStyles } from './assistantUi';
import { SUBMISSION_POLICIES, type SubmissionPolicy } from './assistant/applicationEvidence';
import type { ApplicationPlan } from './assistant/applicationPlan';
import { planSummary } from './assistant/applicationRequest';
import { policyLabel } from './assistant/submissionChecks';
import { redactSubmissionLog } from './assistant/submission';
import type { StandingAuthorization, SubmissionRecord } from './assistant/submissionTypes';
import type { ApplicationDraft } from './assistant/assistantStore';

const dateTime = (at: number | undefined): string => (at ? new Date(at).toISOString().replace('T', ' ').slice(0, 16) : '');

export const PolicyPicker: React.FC<{ policy: SubmissionPolicy; onChange: (policy: SubmissionPolicy) => void }> = ({ policy, onChange }) => {
  const styles = useThemedStyles(createAssistantStyles);
  return (
    <>
      <Text style={styles.label}>Submission policy</Text>
      <View style={styles.chips}>
        {SUBMISSION_POLICIES.map((item) => (
          <TouchableOpacity key={item.id} onPress={() => onChange(item.id)} accessibilityRole="radio" accessibilityState={{ selected: policy === item.id }}
            style={[styles.chip, policy === item.id && styles.chipOn]} testID={`job-policy-${item.id}`}>
            <Text style={policy === item.id ? styles.chipTextOn : styles.chipText}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.hint} testID="job-policy-description">{SUBMISSION_POLICIES.find((item) => item.id === policy)?.description}</Text>
    </>
  );
};

export interface PlanSectionProps {
  plan: ApplicationPlan;
  askFields: ApplicationPlan['fields'];
  fieldAnswers: Record<string, string>;
  goal: string;
  goalPlaceholder: string;
  onFieldAnswer: (id: string, value: string) => void;
  onGoal: (value: string) => void;
}

export const PlanSection: React.FC<PlanSectionProps> = ({ plan, askFields, fieldAnswers, goal, goalPlaceholder, onFieldAnswer, onGoal }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const filled = plan.fields.filter((field) => field.status === 'fill' && field.value).map((field) => `${field.label}: ${field.value}`).join(' · ');
  const blockers = plan.blocking.map((field) => `${field.label}: ${field.question ?? field.reason ?? field.status}`).join(' · ');
  return (
    <>
      <Text style={styles.label}>Planned fields</Text>
      <Text style={styles.body} testID="job-app-plan-summary">{planSummary(plan)}</Text>
      <Text style={styles.hint} testID="job-app-filled">{filled || 'No field is filled from confirmed facts yet.'}</Text>
      <Text style={styles.error} testID="job-app-blockers">{blockers || 'No field is waiting on you.'}</Text>
      {askFields.map((field) => (
        <View key={field.id}>
          <Text style={styles.label}>{field.label}</Text>
          <TextInput value={fieldAnswers[field.id] ?? field.value ?? ''} onChangeText={(value) => onFieldAnswer(field.id, value)} multiline={field.kind === 'behavioral'}
            style={field.kind === 'behavioral' ? [styles.input, styles.multi] : styles.input}
            placeholder={field.question ?? field.reason ?? 'Type the confirmed answer'} testID={`job-app-field-${field.id}`} />
        </View>
      ))}
      <Text style={styles.label}>Why this company (genuine goal)</Text>
      <TextInput value={goal} onChangeText={onGoal} style={styles.input} placeholder={goalPlaceholder} testID="job-app-goal" />
    </>
  );
};

export interface DraftSectionProps {
  app: ApplicationDraft;
  policy: SubmissionPolicy;
  approvalCurrent: boolean;
  busy: boolean;
  onDraft: (value: string) => void;
  onBuild: () => void;
  onSaveProgress: () => void;
  onApprove: () => void;
  onToggle: (field: 'signed' | 'disclosuresAnswered' | 'siteRulesAllowAutomatic') => void;
}

export const DraftSection: React.FC<DraftSectionProps> = (p) => {
  const styles = useThemedStyles(createAssistantStyles);
  const { app, policy } = p;
  const approvalText = app.approval && p.approvalCurrent
    ? `Exact submission approved at ${dateTime(app.approvedAt)}.`
    : app.approval ? 'The draft changed after approval. Review and approve the exact submission again.' : 'Not approved yet.';
  return (
    <>
      <Text style={styles.label}>Application draft (editable; this is the exact export)</Text>
      <TextInput accessibilityLabel="Application draft" value={app.draft ?? ''} onChangeText={p.onDraft} multiline style={[styles.input, styles.multi]} testID="job-app-draft" />
      <View style={styles.row}>
        <Button title="Build draft from fields" variant="outline" size="small" onPress={p.onBuild} disabled={p.busy} testID="job-app-build-draft" />
        <Button title="Save progress" variant="ghost" size="small" onPress={p.onSaveProgress} disabled={p.busy} testID="job-app-save-progress" />
        <Button title="Approve exact submission" size="small" onPress={p.onApprove} disabled={p.busy} testID="job-app-approve" />
      </View>
      <View style={styles.chips}>
        <TouchableOpacity onPress={() => p.onToggle('signed')} accessibilityRole="checkbox" accessibilityState={{ checked: !!app.signed }}
          style={[styles.chip, app.signed && styles.chipOn]} testID="job-app-signed">
          <Text style={app.signed ? styles.chipTextOn : styles.chipText}>I signed or completed the attestation and identity check myself</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => p.onToggle('disclosuresAnswered')} accessibilityRole="checkbox" accessibilityState={{ checked: !!app.disclosuresAnswered }}
          style={[styles.chip, app.disclosuresAnswered && styles.chipOn]} testID="job-app-disclosures">
          <Text style={app.disclosuresAnswered ? styles.chipTextOn : styles.chipText}>I answered sensitive or voluntary disclosures myself</Text>
        </TouchableOpacity>
        {policy !== 'authorized_automatic' ? null : (
          <TouchableOpacity onPress={() => p.onToggle('siteRulesAllowAutomatic')} accessibilityRole="checkbox" accessibilityState={{ checked: !!app.siteRulesAllowAutomatic }}
            style={[styles.chip, app.siteRulesAllowAutomatic && styles.chipOn]} testID="job-app-site-rules">
            <Text style={app.siteRulesAllowAutomatic ? styles.chipTextOn : styles.chipText}>This site's rules allow automatic submission</Text>
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.hint} testID="job-app-approval-status">{approvalText}</Text>
    </>
  );
};

export interface AutomaticSectionProps {
  authorization?: StandingAuthorization;
  siteRulesAccepted: boolean;
  adapterAvailable: boolean;
  ready: boolean;
  busy: boolean;
  onToggleSiteRules: () => void;
  onGrant: () => void;
  onRevoke: () => void;
  onSend: () => void;
}

export const AutomaticSection: React.FC<AutomaticSectionProps> = (p) => {
  const styles = useThemedStyles(createAssistantStyles);
  const auth = p.authorization;
  const status = !auth
    ? 'No standing authorization.'
    : auth.revokedAt !== undefined
      ? `Revoked at ${dateTime(auth.revokedAt)}. Nothing will be sent.`
      : `Granted at ${dateTime(auth.grantedAt)} for ${auth.limits.employers?.join(', ') || 'this employer'}; up to ${auth.limits.maxPerDay ?? '?'} per day and ${auth.limits.maxTotal ?? '?'} in total.`;
  return (
    <View style={styles.divider} testID="job-app-automatic">
      <Text style={styles.label}>Standing authorization</Text>
      <TouchableOpacity onPress={p.onToggleSiteRules} accessibilityRole="checkbox" accessibilityState={{ checked: p.siteRulesAccepted }}
        style={[styles.chip, p.siteRulesAccepted && styles.chipOn]} testID="job-app-auth-site-rules">
        <Text style={p.siteRulesAccepted ? styles.chipTextOn : styles.chipText}>I accept this site's automatic submission rules</Text>
      </TouchableOpacity>
      <View style={styles.row}>
        <Button title="Grant standing authorization" variant="outline" size="small" onPress={p.onGrant} disabled={p.busy} testID="job-app-authorize" />
        <Button title="Revoke" variant="danger" size="small" onPress={p.onRevoke} disabled={p.busy || !auth || auth.revokedAt !== undefined} testID="job-app-revoke" />
      </View>
      <Text style={styles.hint} testID="job-app-auth-status">{status}</Text>
      <Button title="Run authorized automatic submission" size="small" onPress={p.onSend} disabled={p.busy || !p.ready || !p.adapterAvailable} testID="job-app-send-auto" />
      {p.adapterAvailable ? null : <Text style={styles.hint} testID="job-app-no-adapter">No automatic site adapter is configured in this build. Nothing will be sent automatically by this button. Use Auto-fill in browser above: it presses Submit only with active standing authorization and every check passed.</Text>}
    </View>
  );
};

export const ConfirmationSection: React.FC<{
  confirmation: string; busy: boolean; disabled: boolean; onChange: (value: string) => void; onRecord: () => void;
}> = ({ confirmation, busy, disabled, onChange, onRecord }) => {
  const styles = useThemedStyles(createAssistantStyles);
  return (
    <View style={styles.divider}>
      <Text style={styles.label}>Confirmation reference from the site</Text>
      <TextInput value={confirmation} onChangeText={onChange} style={styles.input} placeholder="Reference or confirmation text, not a placeholder" autoCapitalize="characters" testID="job-app-confirmation" />
      <Button title="Record submission with confirmation" size="small" onPress={onRecord} disabled={busy || disabled} testID="job-app-record" />
      <Text style={styles.hint}>For Assisted application: open the posting, send the application yourself, then record the real reference from the site. Atlantis never submits by itself.</Text>
    </View>
  );
};

export interface HistoryProps {
  latest: SubmissionRecord;
  busy: boolean;
  canConfirmManually: boolean;
  onReconcile: () => void;
  onReconcileManual: () => void;
}

export const SubmissionHistorySection: React.FC<HistoryProps> = ({ latest, busy, canConfirmManually, onReconcile, onReconcileManual }) => {
  const styles = useThemedStyles(createAssistantStyles);
  const summary = [
    latest.status,
    latest.confirmationRef ? `confirmation ${latest.confirmationRef}` : '',
    latest.submittedAt ? `submitted ${dateTime(latest.submittedAt)}` : '',
    `policy ${policyLabel(latest.policy)}`,
    latest.versions ? `resume ${latest.versions.resumeFilename} (${latest.versions.resumeVersion})` : '',
  ].filter(Boolean).join(' · ');
  const unconfirmed = latest.status === 'unconfirmed' || latest.status === 'submitting';
  return (
    <View style={styles.divider} testID="job-app-submission">
      <Text style={styles.label}>Latest submission attempt</Text>
      <Text style={styles.body} testID="job-app-submission-status">{summary}</Text>
      <Text style={styles.hint} testID="job-app-log">{redactSubmissionLog(latest.log.slice(-3).join(' '))}</Text>
      {unconfirmed ? (
        <View style={styles.row}>
          <Button title="Check portal and reconcile" variant="outline" size="small" onPress={onReconcile} disabled={busy} testID="job-app-reconcile" />
          <Button title="I found the confirmation myself" variant="outline" size="small" onPress={onReconcileManual} disabled={busy || !canConfirmManually} testID="job-app-reconcile-manual" />
        </View>
      ) : null}
    </View>
  );
};

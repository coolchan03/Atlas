/* eslint-disable complexity -- InputView and RunView each render their full set of states in one place. */
import { PhotoFill } from './PhotoFill';
import { ExtractionReview } from './ExtractionReviewView';
import type { ExtractionEdit } from './extractionReview';
import { CompanyWorkspace } from '../accounting/CompanyWorkspace';
import React from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScreenBackground } from '../components/ScreenBackground';
import { Button, Card } from '../components';
import { recorderService } from '../atlasRecorder/recorderService';
import { saveMarkdown, saveText } from '../study/exportFiles';
import { stepTitles, workflowById, workflowList } from './service';
import { runItems } from './stepProgress';
import { StepProgressList } from './StepProgressList';
import type { InputField } from './engine';
import { paginateOptions } from './customHelpers';
import { workflowInputChars, type WorkflowSource } from './sources';

export type Kind = string;
const titleOf = (id: string): string => workflowById(id)?.title ?? 'Job';
const fail = (title: string) => (e: unknown) => Alert.alert(title, String((e as Error)?.message || e));

export const Shell: React.FC<{ title: string; onBack: (() => void) | undefined; children: React.ReactNode }> = ({ title, onBack, children }) => {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenBackground screenKey="Workflows" />
      <ScreenHeader title={title} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </SafeAreaView>
  );
};


/** The list of jobs and the recent runs. */
export const JobList: React.FC<{ runs: Array<{ id: string; workflowId: string; status: string }>; onPick: (kind: Kind) => void; onOpen: (id: string) => void; onEdit: (id: string | null) => void }> = ({ runs, onPick, onOpen, onEdit }) => {
  const { colors } = useTheme();
  return (
    <Shell title="Multi-step helpers" onBack={undefined}>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Each helper works through fixed steps, shows you the result and waits for your approval before it saves or schedules anything. The AI reads and suggests; plain code checks the numbers and dates.</Text>
      {workflowList().map((w) => (
        <TouchableOpacity key={w.id} onPress={() => onPick(w.id)} testID={`workflow-${w.id}`} accessibilityRole="button">
          <Card style={styles.card}>
            <Text style={[styles.h, { color: colors.text }]}>{w.title}</Text>
            <Text style={{ color: colors.textSecondary }}>{w.summary}</Text>
          </Card>
        </TouchableOpacity>
      ))}
      <Button title="Make your own helper" variant="outline" onPress={() => onEdit(null)} testID="helper-new" />
      {workflowList().filter((w) => w.id.startsWith('custom-')).map((w) => (
        <TouchableOpacity key={w.id} onPress={() => onEdit(w.id.slice('custom-'.length))} accessibilityRole="button" testID={`helper-edit-${w.id}`}>
          <Text style={{ color: colors.primary }}>Edit "{w.title}"</Text>
        </TouchableOpacity>
      ))}
      {runs.length > 0 && <Text style={[styles.h, { color: colors.text }]}>Recent</Text>}
      {runs.map((r) => (
        <TouchableOpacity key={r.id} onPress={() => onOpen(r.id)} style={styles.row} testID={`workflow-run-${r.id}`}>
          <Text style={{ color: colors.text }}>{titleOf(r.workflowId)} · {r.status}</Text>
        </TouchableOpacity>
      ))}
    </Shell>
  );
};

interface InputProps {
  kind: Kind; text: string; setText: (t: string) => void; fields: Record<string, string>; setField: (id: string, value: string) => void;
  recordings: Array<{ id: string; title: string }>; busy: boolean; onFile: () => void; onSharedFile?:()=>void; onStart: () => void; onBack: () => void;
  sources: WorkflowSource[]; onAddSource: (source: Omit<WorkflowSource, 'id'>) => void; onRemoveSource: (id: string) => void;
}

const FieldRow: React.FC<{ field: InputField; value: string; onChange: (v: string) => void }> = ({ field, value, onChange }) => {
  const { colors } = useTheme();
  const [page, setPage] = React.useState(0);
  if (!field.options) {
    return <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={value} onChangeText={onChange} placeholder={field.placeholder ?? field.label} placeholderTextColor={colors.textMuted} testID={`workflow-field-${field.id}`} />;
  }
  const paged = paginateOptions(field.options, page);
  return (
    <View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>{field.label}</Text>
      <View style={styles.chips}>
        {paged.items.map((o) => (
          <TouchableOpacity key={o} onPress={() => onChange(o)} accessibilityRole="radio" accessibilityState={{ selected: value === o }} testID={`workflow-field-${field.id}-${o}`}
            style={[styles.chip, { borderColor: value === o ? colors.primary : colors.border }]}>
            <Text style={{ color: colors.text }}>{o}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {paged.pages > 1 ? (
        <View style={styles.chips}>
          <Button title="Previous choices" variant="outline" disabled={paged.page === 0} onPress={() => setPage(paged.page - 1)} testID={`workflow-field-${field.id}-prev`} />
          <Text style={[styles.note, { color: colors.textSecondary }]} testID={`workflow-field-${field.id}-page`}>Page {paged.page + 1} of {paged.pages}</Text>
          <Button title="More choices" variant="outline" disabled={paged.page >= paged.pages - 1} onPress={() => setPage(paged.page + 1)} testID={`workflow-field-${field.id}-next`} />
        </View>
      ) : null}
    </View>
  );
};

/** Where the text for a job comes from, any extra choices it asks for, and the start button. */
export const InputView: React.FC<InputProps> = (p) => {
  const { colors } = useTheme();
  const workflow = workflowById(p.kind)!;
  const input = workflow.input;
  const preview = workflow.preview;
  const [companyBusy, setCompanyBusy] = React.useState(false);
  const [showAllSteps, setShowAllSteps] = React.useState(false);
  const blocked = p.busy || (p.kind === 'accountant' && companyBusy);
  return (
    <Shell title={titleOf(p.kind)} onBack={p.onBack}>
      {p.kind === 'accountant' && <CompanyWorkspace fields={p.fields} setField={p.setField} busy={p.busy} onBusy={setCompanyBusy} />}
      <Text style={[styles.note, { color: colors.textSecondary }]}>{input.help}</Text>
      {preview && preview.steps.length > 0 ? (
        <Card style={styles.card}>
          <View testID="workflow-step-preview">
            <Text style={[styles.h, { color: colors.text }]}>Step preview ({preview.steps.length})</Text>
            {preview.note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="workflow-preview-note">{preview.note}</Text> : null}
            {preview.ambiguous ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="workflow-preview-ambiguous">This helper has {preview.steps.length} steps. It runs in bounded batches and keeps every instruction complete. Check the preview before you start.</Text> : null}
            {preview.steps.slice(0, showAllSteps ? preview.steps.length : 8).map((step) => (
              <Text key={step.index} style={[styles.note, { color: colors.text }]} testID={`workflow-preview-step-${step.index}`}>
                {step.index + 1}. {step.kind === 'ai' ? 'AI' : step.kind}: {step.label}{step.kind === 'ai' ? (step.tools?.length ? ` [tools: ${step.tools.join(', ')}]` : ' [text-only]') : ''}
              </Text>
            ))}
            {preview.steps.length > 8 && !showAllSteps ? (
              <TouchableOpacity onPress={() => setShowAllSteps(true)} testID="workflow-preview-show-all" accessibilityRole="button">
                <Text style={{ color: colors.primary }}>Show all {preview.steps.length} steps</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </Card>
      ) : null}
      {(input.fields ?? []).map((f) => <FieldRow key={f.id} field={f} value={p.fields[f.id] ?? ''} onChange={(v) => p.setField(f.id, v)} />)}
      <Text style={[styles.h, { color: colors.text }]}>Source attachments (optional)</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>Add a résumé, job posting, note or recording here. Sources are kept separate from your instructions and do not replace typed text.</Text>
      {p.sources.length > 0 && (
        <View testID="workflow-source-list">
          {p.sources.map((s, index) => (
            <View key={s.id} style={styles.chips}>
              <Text style={{ color: colors.text }} testID={`workflow-source-${index}`}>{s.name} ({s.kind}, {s.text.length} characters)</Text>
              <TouchableOpacity onPress={() => p.onRemoveSource(s.id)} disabled={blocked} accessibilityRole="button" testID={`workflow-source-remove-${index}`}>
                <Text style={{ color: colors.primary }}>Remove</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
      {input.fromPhoto && <PhotoFill label={input.fromPhoto.label} read={input.fromPhoto.read} onText={(t) => { const target = input.fromPhoto?.field; const before = (target ? p.fields[target] : p.text)?.trim(); const next = before ? `${before}${input.fromPhoto?.separator ?? ', '}${t}` : t; if (target) p.setField(target, next); else p.setText(next); }} />}
      {input.fromRecording && p.recordings.map((r) => (
        <TouchableOpacity key={r.id} onPress={() => { p.onAddSource({ kind: 'recording', name: r.title, text: recorderService.transcript(r.id) }); if (input.fields?.some((f) => f.id === 'title')) p.setField('title', r.title); }} style={styles.row} testID={`workflow-rec-${r.id}`}>
          <Text style={{ color: colors.primary }}>Add recording: {r.title}</Text>
        </TouchableOpacity>
      ))}
      <View style={styles.chips}>
        {p.onSharedFile&&<Button title="Import shared file" variant="outline" onPress={p.onSharedFile} disabled={blocked} testID="workflow-import-shared"/>}
        <Button title="Choose a file" variant="outline" onPress={p.onFile} disabled={blocked} testID="workflow-add-file" />
      </View>
      <Text style={[styles.h, { color: colors.text }]}>Instructions</Text>
      <TextInput style={[styles.input, styles.big, { color: colors.text, borderColor: colors.border }]} value={p.text} onChangeText={p.setText} multiline textAlignVertical="top"
        placeholder={input.placeholder ?? 'Type instructions or notes here'} placeholderTextColor={colors.textMuted} testID="workflow-text" />
      <View style={styles.chips}>
        <Button title="Start" onPress={p.onStart} disabled={blocked || workflowInputChars(p.text, p.sources) < input.minChars || (p.kind === 'accountant' && !!p.fields.companyId && !p.fields.accountId)} testID="workflow-start" />
      </View>
      {p.busy && <ActivityIndicator color={colors.primary} />}
    </Shell>
  );
};

type AnyRun = {
  id: string; workflowId: string; step: number; status: string; log: string[]; error?: string; ctx: any;
  notice?: string; generation?: number; definitionRevision?: string; rulesError?: string; rulesSaved?: boolean;
  waiting?: { kind: string; title: string; summary?: string; questions?: Array<{ id: string; text: string; options?: string[] }> };
};
interface RunProps {
  run: AnyRun; busy: boolean; answers: Record<string, string>; setAnswers: (fn: (a: Record<string, string>) => Record<string, string>) => void;
  onContinue: () => void; onApprove: () => void; onCancel: () => void; onBack: () => void; onResume: () => void;
  onExtractionEdit?: (edit: ExtractionEdit) => void;
  onSaveHelper?: () => void;
  onRetryRules?: () => void;
}

const QuestionCard: React.FC<{ q: { id: string; text: string; options?: string[] }; selected?: string; onPick: (id: string, value: string) => void }> = ({ q, selected, onPick }) => {
  const { colors } = useTheme();
  const [page, setPage] = React.useState(0);
  const paged = paginateOptions(q.options ?? [], page);
  return (
    <Card style={styles.card}>
      <Text style={{ color: colors.text }}>{q.text}</Text>
      <View style={styles.chips}>
        {paged.items.map((o) => (
          <TouchableOpacity key={o} onPress={() => onPick(q.id, o)} accessibilityRole="radio" accessibilityState={{ selected: selected === o }}
            style={[styles.chip, { borderColor: selected === o ? colors.primary : colors.border }]} testID={`answer-${q.id}-${o}`}>
            <Text style={{ color: colors.text }}>{o}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {paged.pages > 1 ? (
        <View style={styles.chips}>
          <Button title="Previous choices" variant="outline" disabled={paged.page === 0} onPress={() => setPage(paged.page - 1)} testID={`answer-${q.id}-prev`} />
          <Text style={[styles.note, { color: colors.textSecondary }]} testID={`answer-${q.id}-page`}>Page {paged.page + 1} of {paged.pages}</Text>
          <Button title="More choices" variant="outline" disabled={paged.page >= paged.pages - 1} onPress={() => setPage(paged.page + 1)} testID={`answer-${q.id}-next`} />
        </View>
      ) : null}
    </Card>
  );
};

const Questions: React.FC<RunProps> = ({ run, busy, answers, setAnswers, onContinue }) => {
  const { colors } = useTheme();
  return (
    <View testID="workflow-questions">
      <Text style={[styles.h, { color: colors.text }]}>{run.waiting!.title}</Text>
      {run.waiting!.questions!.map((q) => (
        <QuestionCard key={q.id} q={q} selected={answers[q.id]} onPick={(id, value) => setAnswers((a) => ({ ...a, [id]: value }))} />
      ))}
      <Button title="Continue" disabled={busy} testID="workflow-continue" onPress={onContinue} />
    </View>
  );
};

/** The finished job: what it made, and the buttons to keep it. */
const Done: React.FC<{ run: AnyRun; onSaveHelper?: () => void }> = ({ run, onSaveHelper }) => {
  const { colors } = useTheme();
  const { csv, note, reminded, reminders } = run.ctx;
  return (
    <>
      {!!csv && <Button title="Save the CSV" testID="workflow-save-csv" onPress={() => { saveText(run.workflowId === 'structured-extraction' ? 'extracted-evidence.csv' : run.workflowId === 'scenario-comparison' ? 'scenario-comparison.csv' : 'bank-statement.csv', csv).catch(fail('Could not save')); }} />}
      {!!note && <Button title="Save the note" testID="workflow-save-note" onPress={() => { saveMarkdown(`${run.workflowId}-note.md`, note).catch(fail('Could not save')); }} />}
      {!!reminded && <Text style={{ color: colors.text }}>The reminder is set. You can see it under Scheduled tasks.</Text>}
      {!!reminders && <Text style={{ color: colors.text }}>{reminders} reminder{reminders === 1 ? '' : 's'} set under Scheduled tasks.</Text>}
      {!!onSaveHelper && <Button title="Save as reusable helper" variant="outline" testID="workflow-save-helper" onPress={onSaveHelper} />}
    </>
  );
};

/** One run: its steps so far, then whatever it needs next (answers, approval, or the saved result). */
export const RunView: React.FC<RunProps> = (p) => {
  const { colors } = useTheme();
  const { run } = p;
  return (
    <Shell title={titleOf(run.workflowId)} onBack={p.onBack}>
      {run.workflowId === 'accountant' && run.ctx.scope && <Text style={{ color: colors.text }}>{run.ctx.scope.companyName} · {run.ctx.scope.accountName} · {run.ctx.year}</Text>}
      <StepProgressList items={runItems(stepTitles(run.workflowId), run)} testID="workflow-steps" />
      {p.busy && <ActivityIndicator color={colors.primary} />}
      {(run.status === 'running' || run.status === 'waiting') && (
        <Button title="Stop" variant="outline" testID="workflow-stop" onPress={p.onCancel} />
      )}
      {!!run.notice && <Text style={[styles.note, { color: colors.textSecondary }]} testID="workflow-notice">{run.notice}</Text>}
      {run.status === 'failed' && <Text style={[styles.error, { color: colors.error }]} testID="workflow-error">{run.error}</Text>}
      {(run.status === 'failed' || run.status === 'running') && !p.busy && (
        <Button title={run.status === 'failed' ? 'Try this step again' : 'Carry on'} variant="outline" testID="workflow-resume" onPress={p.onResume} />
      )}
      {run.status === 'waiting' && run.waiting?.kind === 'ask' && <Questions {...p} />}
      {run.status === 'waiting' && run.waiting?.kind === 'confirm' && (
        <View testID="workflow-confirm">
          <Text style={[styles.h, { color: colors.text }]}>{run.waiting.title}</Text>
          {run.workflowId === 'structured-extraction' && p.onExtractionEdit ? <ExtractionReview rows={run.ctx.rows ?? []} source={run.ctx.source} busy={p.busy} onChange={p.onExtractionEdit}/> : <Text style={{ color: colors.text }}>{run.waiting.summary}</Text>}
          <View style={styles.chips}>
            <Button title="Approve" disabled={p.busy} testID="workflow-approve" onPress={p.onApprove} />
            <Button title="Cancel" variant="outline" testID="workflow-cancel-confirm" onPress={p.onCancel} />
          </View>
        </View>
      )}
      {run.status === 'done' && <Done run={run} onSaveHelper={p.onSaveHelper} />}
      {run.rulesSaved === true && <Text style={[styles.note, { color: colors.textSecondary }]} testID="workflow-rules-saved">Category rules saved for the next statement.</Text>}
      {!!run.rulesError && (
        <View testID="workflow-rules-error" style={styles.card}>
          <Text style={[styles.note, { color: colors.error }]}>The statement is saved, but the category rules were not saved: {run.rulesError}</Text>
          {p.onRetryRules ? <Button title="Retry saving rules" variant="outline" testID="workflow-retry-rules" onPress={p.onRetryRules} /> : null}
        </View>
      )}
    </Shell>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, paddingBottom: 80, gap: SPACING.md },
  note: { ...TYPOGRAPHY.bodySmall },
  h: { ...TYPOGRAPHY.h3 },
  card: { marginBottom: SPACING.sm },
  error: { ...TYPOGRAPHY.body },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  big: { minHeight: 180 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  row: { paddingVertical: SPACING.sm },
});

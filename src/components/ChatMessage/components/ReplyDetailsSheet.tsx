import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../../theme';
import { SPACING, TYPOGRAPHY } from '../../../constants';
import { AnimatedPressable } from '../../AnimatedPressable';
import { Button } from '../../Button';
import { CitationChips } from '../../CitationChips';
import { whyAnswer, hasWhyAnswer, type WhyAnswer } from '../../../study/whyReply';
import { undoRun } from '../../../services/undo/undoLog';
import { FEEDBACK_LABELS, type FeedbackKind } from '../../../services/replyFeedback';
import type { CheckedCitation } from '../../../study/citations';
import type { GenerationMeta } from '../../../types';
import { formatDuration } from '../utils';

const KINDS = Object.keys(FEEDBACK_LABELS) as FeedbackKind[];
const STATUS_WORD: Record<string, string> = { ok: 'worked', error: 'failed', empty: 'gave nothing back' };

export interface ReplyFact {
  key: string;
  label: string;
  value: string;
}

function contentFacts(content: string, generationTimeMs?: number): ReplyFact[] {
  const facts: ReplyFact[] = [];
  const text = (content ?? '').trim();
  if (text) {
    const words = text.split(/\s+/).filter(Boolean).length;
    facts.push({
      key: 'length',
      label: 'Reply length',
      value: `${words} ${words === 1 ? 'word' : 'words'} · ${text.length} characters`,
    });
  }
  if (generationTimeMs != null) facts.push({ key: 'time', label: 'Reply time', value: formatDuration(generationTimeMs) });
  return facts;
}

function modelFacts(meta: Partial<GenerationMeta>): ReplyFact[] {
  const facts: ReplyFact[] = [];
  if (meta.modelName) facts.push({ key: 'model', label: 'Model', value: meta.modelName });
  if (meta.gpuBackend || meta.gpu !== undefined) {
    const backend = meta.gpuBackend || (meta.gpu ? 'GPU' : 'CPU');
    const layers = meta.gpuLayers && meta.gpuLayers > 0 ? ` · ${meta.gpuLayers} GPU layers` : '';
    facts.push({ key: 'backend', label: 'Backend', value: `${backend}${layers}` });
  }
  if (meta.cacheType) facts.push({ key: 'cache', label: 'Memory cache', value: meta.cacheType });
  return facts;
}

function speedFacts(meta: Partial<GenerationMeta>): ReplyFact[] {
  const facts: ReplyFact[] = [];
  const tps = meta.decodeTokensPerSecond && meta.decodeTokensPerSecond > 0 ? meta.decodeTokensPerSecond : meta.tokensPerSecond;
  if (tps && tps > 0) facts.push({ key: 'speed', label: 'Speed', value: `${tps.toFixed(1)} tokens/s` });
  if (meta.tokenCount && meta.tokenCount > 0) facts.push({ key: 'tokens', label: 'Tokens', value: `${meta.tokenCount}` });
  if (meta.timeToFirstToken && meta.timeToFirstToken > 0) facts.push({ key: 'first-token', label: 'First token', value: `${meta.timeToFirstToken.toFixed(2)}s` });
  if (meta.prefillTokensPerSecond && meta.prefillTokensPerSecond > 0) facts.push({ key: 'prefill', label: 'Prompt speed', value: `${meta.prefillTokensPerSecond.toFixed(0)} tokens/s` });
  if (meta.modelLoadTimeSeconds && meta.modelLoadTimeSeconds > 0) facts.push({ key: 'load', label: 'Model load', value: `${meta.modelLoadTimeSeconds.toFixed(1)}s` });
  return facts;
}

function imageFacts(meta: Partial<GenerationMeta>): ReplyFact[] {
  const facts: ReplyFact[] = [];
  if (meta.steps != null) facts.push({ key: 'steps', label: 'Image steps', value: `${meta.steps}` });
  if (meta.guidanceScale != null) facts.push({ key: 'guidance', label: 'Guidance scale', value: `${meta.guidanceScale}` });
  if (meta.resolution) facts.push({ key: 'resolution', label: 'Image size', value: meta.resolution });
  return facts;
}

/** Real facts about one reply, from its message and generation record only. Empty fields are left out. */
export function buildReplyFacts(input: { meta?: Partial<GenerationMeta>; content: string; generationTimeMs?: number }): ReplyFact[] {
  const facts = contentFacts(input.content, input.generationTimeMs);
  if (!input.meta) return facts;
  return [...facts, ...modelFacts(input.meta), ...speedFacts(input.meta), ...imageFacts(input.meta)];
}

function DetailRow({ testID, icon, label, onPress }: { testID: string; icon: string; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <AnimatedPressable
      testID={testID}
      hapticType="selection"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[local.row, { borderBottomColor: colors.border }]}
    >
      <Icon name={icon} size={18} color={colors.textSecondary} />
      <Text style={[local.rowText, { color: colors.text }]}>{label}</Text>
    </AnimatedPressable>
  );
}

function FactsSection({ facts }: { facts: ReplyFact[] }) {
  const { colors } = useTheme();
  return (
    <View style={local.section} testID="reply-facts">
      <Text style={[local.heading, { color: colors.textSecondary }]}>About this reply</Text>
      {facts.map((fact) => (
        <View key={fact.key} style={local.factRow} testID={`reply-fact-${fact.key}`}>
          <Text style={[local.factLabel, { color: colors.textMuted }]}>{fact.label}</Text>
          <Text style={[local.factValue, { color: colors.text }]}>{fact.value}</Text>
        </View>
      ))}
    </View>
  );
}

function FeedbackSection({ onFeedback }: { onFeedback: (kind: FeedbackKind) => void }) {
  const { colors } = useTheme();
  return (
    <View style={local.section} testID="reply-feedback">
      <Text style={[local.heading, { color: colors.textSecondary }]}>What's wrong with this reply?</Text>
      <View style={local.chipRow}>
        {KINDS.map((kind) => (
          <AnimatedPressable
            key={kind}
            testID={`action-feedback-${kind}`}
            hapticType="selection"
            accessibilityRole="button"
            accessibilityLabel={FEEDBACK_LABELS[kind]}
            onPress={() => onFeedback(kind)}
            style={[local.chip, { borderColor: colors.border }]}
          >
            <Text style={[local.chipText, { color: colors.text }]}>{FEEDBACK_LABELS[kind]}</Text>
          </AnimatedPressable>
        ))}
      </View>
      <Text style={[local.note, { color: colors.textMuted }]}>Saved for review. Nothing changes until you approve it in Approvals.</Text>
    </View>
  );
}

function ChecksSection({ canCheckAnswer, onCheckAnswer, canCheckSources, onCheckSources, canAsk, onAsk }: {
  canCheckAnswer?: boolean; onCheckAnswer?: () => void;
  canCheckSources?: boolean; onCheckSources?: () => void;
  canAsk?: boolean; onAsk?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={local.section} testID="reply-checks">
      <Text style={[local.heading, { color: colors.textSecondary }]}>Check or ask</Text>
      {canCheckAnswer && !!onCheckAnswer && (
        <DetailRow testID="action-check-answer" icon="check-circle" label="Check this answer" onPress={onCheckAnswer} />
      )}
      {canCheckSources && !!onCheckSources && (
        <DetailRow testID="action-check-sources" icon="search" label="Check against my sources" onPress={onCheckSources} />
      )}
      {canAsk && !!onAsk && (
        <DetailRow testID="action-ask" icon="corner-down-right" label="Ask about this" onPress={onAsk} />
      )}
    </View>
  );
}

function WhySection({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={local.section} testID={testID}>
      <Text style={[local.heading, { color: colors.textSecondary }]}>{title}</Text>
      {children}
    </View>
  );
}

function ToolLine({ tool, index }: { tool: NonNullable<GenerationMeta['toolsUsed']>[number]; index: number }) {
  const { colors } = useTheme();
  return (
    <Text testID={`why-tool-${index}`} style={[local.body, { color: colors.text }]}>
      {`${tool.name} — ${STATUS_WORD[tool.status] ?? tool.status}: ${tool.summary}`}
    </Text>
  );
}

function ToolsUsedSection({ toolsUsed }: { toolsUsed: NonNullable<GenerationMeta['toolsUsed']> }) {
  const { colors } = useTheme();
  return (
    <WhySection title="Tools used in this reply" testID="why-tools">
      {toolsUsed.length > 0
        ? toolsUsed.map((tool, index) => <ToolLine key={`${tool.name}-${index}`} tool={tool} index={index} />)
        : <Text style={[local.body, { color: colors.text }]}>No tools ran for this reply.</Text>}
    </WhySection>
  );
}

function WhySections({ a, meta }: { a: WhyAnswer; meta?: Partial<GenerationMeta> }) {
  const { colors } = useTheme();
  const toolsUsed = meta?.toolsUsed;
  return (
    <>
      {!!a.model && <WhySection title="Model"><Text style={[local.body, { color: colors.text }]}>{a.model}</Text></WhySection>}
      {a.memories.length > 0 && (
        <WhySection title="Memories">
          {a.memories.map((m) => <Text key={m} style={[local.body, { color: colors.text }]}>{m}</Text>)}
        </WhySection>
      )}
      {a.sources.length > 0 && <WhySection title="Sources"><CitationChips cites={a.sources} testID="why-sources" /></WhySection>}
      {a.tools.length > 0 && <WhySection title="Tools it could use"><Text style={[local.body, { color: colors.text }]}>{a.tools.join(', ')}</Text></WhySection>}
      {!!toolsUsed && <ToolsUsedSection toolsUsed={toolsUsed} />}
      {a.settings.length > 0 && (
        <WhySection title="Settings">
          {a.settings.map((s) => <Text key={s} style={[local.body, { color: colors.text }]}>{s}</Text>)}
        </WhySection>
      )}
      {a.cutOff && <Text testID="why-cut-off" style={[local.body, { color: colors.textSecondary }]}>The reply was cut off at the length limit.</Text>}
    </>
  );
}

function UndoRunSection({ runId }: { runId: string }) {
  const { colors } = useTheme();
  const [undoLines, setUndoLines] = useState<string[] | null>(null);
  const [undoing, setUndoing] = useState(false);
  const pressed = async () => {
    if (undoing) return;
    setUndoing(true);
    try {
      const lines = await undoRun(runId);
      setUndoLines(lines.length ? lines : ['No files were changed by this reply, so there is nothing to undo.']);
    } catch (e) {
      setUndoLines([e instanceof Error ? e.message : 'Could not undo this run.']);
    } finally {
      setUndoing(false);
    }
  };
  return (
    <WhySection title="File changes" testID="why-undo">
      <Text style={[local.body, { color: colors.textSecondary }]}>Undo puts back the files this reply changed, or removes the files it created.</Text>
      {undoLines === null ? (
        <Button title={undoing ? 'Undoing' : 'Undo this run'} size="small" variant="outline" disabled={undoing} onPress={() => { void pressed(); }} testID="why-undo-run" />
      ) : (
        undoLines.map((line, i) => (
          <Text key={`${line}-${i}`} testID={i === 0 ? 'why-undo-note' : `why-undo-note-${i}`} style={[local.body, { color: colors.text }]}>{line}</Text>
        ))
      )}
    </WhySection>
  );
}

function WhyReceipt({ meta, sources }: { meta?: Partial<GenerationMeta>; sources: CheckedCitation[] }) {
  const { colors } = useTheme();
  const a = whyAnswer(meta, sources);
  const toolsUsed = meta?.toolsUsed ?? [];
  const run = meta?.undoRun;
  const showEmpty = !hasWhyAnswer(a) && toolsUsed.length === 0 && !run;
  return (
    <View testID="why-answer" style={local.why}>
      <Text style={[local.heading, { color: colors.textSecondary }]}>Why this reply</Text>
      {showEmpty && (
        <Text testID="why-empty" style={[local.body, { color: colors.textSecondary }]}>Nothing was recorded about what this reply was written from.</Text>
      )}
      <WhySections a={a} meta={meta} />
      {!!run && <UndoRunSection key={run} runId={run} />}
    </View>
  );
}

export interface ReplyDetailsViewProps {
  meta?: Partial<GenerationMeta>;
  sources: CheckedCitation[];
  content: string;
  generationTimeMs?: number;
  canFeedback?: boolean;
  onFeedback?: (kind: FeedbackKind) => void;
  canCheckAnswer?: boolean;
  onCheckAnswer?: () => void;
  canCheckSources?: boolean;
  onCheckSources?: () => void;
  canAsk?: boolean;
  onAsk?: () => void;
  onBack: () => void;
}

/** Reply details view, shown inside the action sheet: facts, feedback, checks and the "why this reply" receipt. */
export const ReplyDetailsView: React.FC<ReplyDetailsViewProps> = ({
  meta, sources, content, generationTimeMs,
  canFeedback, onFeedback, canCheckAnswer, onCheckAnswer, canCheckSources, onCheckSources, canAsk, onAsk, onBack,
}) => {
  const { colors } = useTheme();
  const facts = buildReplyFacts({ meta, content, generationTimeMs });
  return (
    <View testID="reply-details-sheet" style={local.content}>
      <TouchableOpacity testID="reply-details-back" accessibilityRole="button" accessibilityLabel="Back to actions" onPress={onBack} style={local.backRow} hitSlop={8}>
        <Icon name="chevron-left" size={18} color={colors.primary} />
        <Text style={[local.backText, { color: colors.primary }]}>Back to actions</Text>
      </TouchableOpacity>
      {facts.length > 0 && <FactsSection facts={facts} />}
      {!!canFeedback && !!onFeedback && <FeedbackSection onFeedback={onFeedback} />}
      {(canCheckAnswer || canCheckSources || canAsk) && (
        <ChecksSection
          canCheckAnswer={canCheckAnswer}
          onCheckAnswer={onCheckAnswer}
          canCheckSources={canCheckSources}
          onCheckSources={onCheckSources}
          canAsk={canAsk}
          onAsk={onAsk}
        />
      )}
      <WhyReceipt meta={meta} sources={sources} />
    </View>
  );
};

const local = StyleSheet.create({
  content: { paddingBottom: SPACING.sm, gap: SPACING.md },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 40 },
  backText: { ...TYPOGRAPHY.bodySmall },
  section: { gap: SPACING.xs },
  why: { gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.bodySmall },
  body: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.meta },
  factRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, paddingVertical: 3 },
  factLabel: { ...TYPOGRAPHY.bodySmall, width: 112 },
  factValue: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  chip: { borderWidth: 1, borderRadius: 16, minHeight: 44, paddingHorizontal: SPACING.md, alignItems: 'center', justifyContent: 'center' },
  chipText: { ...TYPOGRAPHY.bodySmall },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: 10, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { ...TYPOGRAPHY.body },
});

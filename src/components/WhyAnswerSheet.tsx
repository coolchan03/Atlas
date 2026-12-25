import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppSheet } from './AppSheet';
import { Button } from './Button';
import { CitationChips } from './CitationChips';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { whyAnswer, hasWhyAnswer } from '../study/whyReply';
import { undoRun } from '../services/undo/undoLog';
import type { CheckedCitation } from '../study/citations';
import type { GenerationMeta } from '../types';

const STATUS_WORD: Record<string, string> = { ok: 'worked', error: 'failed', empty: 'gave nothing back' };

/** "Why this answer": the memories, sources, tools and settings that produced one reply. Opened from the reply's action menu. */
export const WhyAnswerSheet: React.FC<{ visible: boolean; onClose: () => void; meta?: Partial<GenerationMeta>; sources: CheckedCitation[] }> = ({ visible, onClose, meta, sources }) => {
  const { colors } = useTheme();
  const [undoLines, setUndoLines] = useState<string[] | null>(null);
  const [undoing, setUndoing] = useState(false);
  const a = whyAnswer(meta, sources);
  const toolsUsed = meta?.toolsUsed ?? [];
  const run = meta?.undoRun;

  // A fresh sheet starts with no undo result from the last reply it showed.
  useEffect(() => { setUndoLines(null); setUndoing(false); }, [visible, run]);

  const undoPressed = async () => {
    if (!run || undoing) return;
    setUndoing(true);
    try {
      const lines = await undoRun(run);
      setUndoLines(lines.length ? lines : ['No files were changed by this reply, so there is nothing to undo.']);
    } catch (e) {
      setUndoLines([e instanceof Error ? e.message : 'Could not undo this run.']);
    } finally {
      setUndoing(false);
    }
  };

  const section = (title: string, children: React.ReactNode, testID?: string) => (
    <View style={styles.section} testID={testID}>
      <Text style={[styles.heading, { color: colors.textSecondary }]}>{title}</Text>
      {children}
    </View>
  );
  const line = (text: string, key?: string) => <Text key={key ?? text} style={[styles.body, { color: colors.text }]}>{text}</Text>;
  const toolLine = (t: NonNullable<GenerationMeta['toolsUsed']>[number], i: number) => (
    <Text key={`${t.name}-${i}`} testID={`why-tool-${i}`} style={[styles.body, { color: colors.text }]}>
      {`${t.name} — ${STATUS_WORD[t.status] ?? t.status}: ${t.summary}`}
    </Text>
  );
  return (
    <AppSheet visible={visible} onClose={onClose} enableDynamicSizing title="Why this answer">
      <View testID="why-answer" style={styles.content}>
        {!hasWhyAnswer(a) && !toolsUsed.length && !run && <Text testID="why-empty" style={[styles.body, { color: colors.textSecondary }]}>Nothing was recorded about what this reply was written from.</Text>}
        {!!a.model && section('Model', line(a.model))}
        {!!a.memories.length && section('Memories', a.memories.map((m) => line(m)))}
        {!!a.sources.length && section('Sources', <CitationChips cites={a.sources} testID="why-sources" />)}
        {!!a.tools.length && section('Tools it could use', line(a.tools.join(', ')))}
        {!!meta && Array.isArray(meta.toolsUsed) && section('Tools used in this reply',
          toolsUsed.length ? toolsUsed.map(toolLine) : line('No tools ran for this reply.', 'no-tools'), 'why-tools')}
        {!!a.settings.length && section('Settings', a.settings.map((s) => line(s)))}
        {a.cutOff && <Text testID="why-cut-off" style={[styles.body, { color: colors.textSecondary }]}>The reply was cut off at the length limit.</Text>}
        {!!run && (
          <View style={styles.section} testID="why-undo">
            <Text style={[styles.heading, { color: colors.textSecondary }]}>File changes</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>Undo puts back the files this reply changed, or removes the files it created.</Text>
            {undoLines === null ? (
              <Button title={undoing ? 'Undoing' : 'Undo this run'} size="small" variant="outline" disabled={undoing} onPress={() => { void undoPressed(); }} testID="why-undo-run" />
            ) : (
              undoLines.map((l, i) => <Text key={`${l}-${i}`} testID={i === 0 ? 'why-undo-note' : `why-undo-note-${i}`} style={[styles.body, { color: colors.text }]}>{l}</Text>)
            )}
          </View>
        )}
      </View>
    </AppSheet>
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.lg, gap: SPACING.md },
  section: { gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.bodySmall },
  body: { ...TYPOGRAPHY.body },
});

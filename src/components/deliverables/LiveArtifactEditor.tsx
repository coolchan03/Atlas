import React, { useMemo, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { Button } from '../Button';
import {
  addDocBlock, addMetric, addSheetRow, addSlide, canRedoArtifact, canUndoArtifact, commitArtifactHistory,
  createArtifact, createArtifactHistory, createArtifactStorage, redoArtifactHistory, removeDocBlock, removeMetric,
  removeSlide, setArtifactTitle, setDocBlockText, setSheetCell, undoArtifactHistory, updateMetric, updateSlide,
  upsertArtifact, type Artifact, type ArtifactKind, type ArtifactStorage, type DashboardArtifact, type DocArtifact,
  type SheetArtifact, type SlidesArtifact,
} from '../../deliverables/artifacts';
import { buildArtifactHtml } from '../../deliverables/htmlExport';

type Colors = ReturnType<typeof useTheme>['colors'];

function DocEditor({ artifact, colors, onChange }: { artifact: DocArtifact; colors: Colors; onChange: (next: Artifact) => void }) {
  return (
    <View style={styles.group}>
      {artifact.blocks.map((block, index) => (
        <View key={block.id} style={styles.row}>
          <TextInput testID={`artifact-block-${index}`} value={block.text} multiline onChangeText={(text) => onChange(setDocBlockText(artifact, block.id, text))}
            placeholder={block.style === 'heading' ? 'Heading' : 'Write here…'} placeholderTextColor={colors.textMuted}
            accessibilityLabel={`Block ${index + 1} text`}
            style={[styles.input, block.style === 'heading' && styles.headingInput, { color: colors.text, borderColor: colors.border }]} />
          {artifact.blocks.length > 1 ? <Button title="Remove block" size="small" variant="ghost" onPress={() => onChange(removeDocBlock(artifact, block.id))} testID={`artifact-remove-block-${index}`} /> : null}
        </View>
      ))}
      <Button title="Add block" size="small" variant="outline" onPress={() => onChange(addDocBlock(artifact))} testID="artifact-add-block" />
    </View>
  );
}

function SheetEditor({ artifact, colors, onChange }: { artifact: SheetArtifact; colors: Colors; onChange: (next: Artifact) => void }) {
  return (
    <View style={styles.group}>
      {artifact.rows.map((row, r) => (
        <View key={`row-${String(r)}`} style={styles.sheetRow}>
          {row.map((cell, c) => (
            <TextInput key={`cell-${String(r)}-${String(c)}`} testID={`artifact-cell-${String(r)}-${String(c)}`} value={cell}
              onChangeText={(text) => onChange(setSheetCell(artifact, r, c, text))} accessibilityLabel={`Cell row ${r + 1} column ${c + 1}`}
              style={[styles.cell, { color: colors.text, borderColor: colors.border }]} />
          ))}
        </View>
      ))}
      <Button title="Add row" size="small" variant="outline" onPress={() => onChange(addSheetRow(artifact))} testID="artifact-add-row" />
    </View>
  );
}

function SlidesEditor({ artifact, colors, onChange }: { artifact: SlidesArtifact; colors: Colors; onChange: (next: Artifact) => void }) {
  return (
    <View style={styles.group}>
      {artifact.slides.map((slide, index) => (
        <View key={slide.id} style={styles.cardRow}>
          <TextInput testID={`artifact-slide-title-${index}`} value={slide.title} onChangeText={(text) => onChange(updateSlide(artifact, slide.id, { title: text }))}
            accessibilityLabel={`Slide ${index + 1} title`} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput testID={`artifact-slide-bullets-${index}`} value={slide.bullets.join('\n')} multiline onChangeText={(text) => onChange(updateSlide(artifact, slide.id, { bullets: text.split('\n') }))}
            placeholder="One bullet per line" placeholderTextColor={colors.textMuted} accessibilityLabel={`Slide ${index + 1} bullets`}
            style={[styles.input, styles.multiline, { color: colors.text, borderColor: colors.border }]} />
          {artifact.slides.length > 1 ? <Button title="Remove slide" size="small" variant="ghost" onPress={() => onChange(removeSlide(artifact, slide.id))} testID={`artifact-remove-slide-${index}`} /> : null}
        </View>
      ))}
      <Button title="Add slide" size="small" variant="outline" onPress={() => onChange(addSlide(artifact))} testID="artifact-add-slide" />
    </View>
  );
}

function DashboardEditor({ artifact, colors, onChange }: { artifact: DashboardArtifact; colors: Colors; onChange: (next: Artifact) => void }) {
  return (
    <View style={styles.group}>
      {artifact.metrics.map((metric, index) => (
        <View key={metric.id} style={styles.cardRow}>
          <TextInput testID={`artifact-metric-label-${index}`} value={metric.label} onChangeText={(text) => onChange(updateMetric(artifact, metric.id, { label: text }))}
            accessibilityLabel={`Metric ${index + 1} label`} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <View style={styles.metricRow}>
            <TextInput testID={`artifact-metric-value-${index}`} value={metric.value} onChangeText={(text) => onChange(updateMetric(artifact, metric.id, { value: text }))}
              accessibilityLabel={`Metric ${index + 1} value`} style={[styles.input, styles.flex, { color: colors.text, borderColor: colors.border }]} />
            <TextInput testID={`artifact-metric-unit-${index}`} value={metric.unit ?? ''} onChangeText={(text) => onChange(updateMetric(artifact, metric.id, { unit: text }))}
              accessibilityLabel={`Metric ${index + 1} unit`} placeholder="Unit" placeholderTextColor={colors.textMuted} style={[styles.input, styles.unit, { color: colors.text, borderColor: colors.border }]} />
          </View>
          {artifact.metrics.length > 1 ? <Button title="Remove metric" size="small" variant="ghost" onPress={() => onChange(removeMetric(artifact, metric.id))} testID={`artifact-remove-metric-${index}`} /> : null}
        </View>
      ))}
      <Button title="Add metric" size="small" variant="outline" onPress={() => onChange(addMetric(artifact))} testID="artifact-add-metric" />
    </View>
  );
}

function ArtifactPreview({ artifact }: { artifact: Artifact }) {
  const { colors } = useTheme();
  return (
    <View testID="artifact-preview" style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.previewTitle, { color: colors.text }]}>{artifact.title}</Text>
      {artifact.kind === 'doc' && artifact.blocks.map((block) => (
        <Text key={block.id} style={[{ color: colors.text }, block.style === 'heading' && styles.previewHeading]}>{block.text || ' '}</Text>
      ))}
      {artifact.kind === 'sheet' && artifact.rows.map((row, r) => (
        <Text key={`preview-row-${String(r)}`} style={{ color: colors.text }}>{row.join(' | ')}</Text>
      ))}
      {artifact.kind === 'slides' && artifact.slides.map((slide) => (
        <View key={slide.id} style={styles.previewSlide}>
          <Text style={[styles.previewHeading, { color: colors.text }]}>{slide.title}</Text>
          {slide.bullets.map((line) => <Text key={line} style={{ color: colors.textSecondary }}>• {line}</Text>)}
        </View>
      ))}
      {artifact.kind === 'dashboard' && artifact.metrics.map((metric) => (
        <Text key={metric.id} style={{ color: colors.text }}><Text style={styles.previewHeading}>{metric.label}: </Text>{metric.value}{metric.unit ? ` ${metric.unit}` : ''}</Text>
      ))}
    </View>
  );
}

export interface LiveArtifactEditorProps {
  initialArtifact?: Artifact;
  kind?: ArtifactKind;
  storage?: ArtifactStorage;
  onExport?: (html: string) => void;
  onSaved?: (artifact: Artifact) => void;
  now?: number;
}

/** Editor for live artifacts: edit/add blocks or rows, undo/redo, safe preview, safe HTML export and local save. */
export function LiveArtifactEditor({ initialArtifact, kind = 'doc', storage, onExport, onSaved, now }: LiveArtifactEditorProps) {
  const { colors } = useTheme();
  const store = useMemo(() => storage ?? createArtifactStorage(), [storage]);
  const [history, setHistory] = useState(() => createArtifactHistory(initialArtifact ?? createArtifact(kind, 'Untitled', { now })));
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const artifact = history.present;
  const edit = (next: Artifact) => { setStatus(''); setHistory((current) => commitArtifactHistory(current, next)); };
  const changeTitle = (title: string) => edit(setArtifactTitle(artifact, title, now));
  const undo = () => { setStatus(''); setHistory((current) => undoArtifactHistory(current)); };
  const redo = () => { setStatus(''); setHistory((current) => redoArtifactHistory(current)); };
  const exportHtml = () => {
    const html = buildArtifactHtml(artifact);
    if (onExport) { onExport(html); setStatus('HTML exported with all text escaped.'); return; }
    Share.share({ title: artifact.title, message: html })
      .then(() => setStatus('HTML exported with all text escaped.'))
      .catch((error) => setStatus(`Could not share the HTML: ${error instanceof Error ? error.message : String(error)}`));
  };
  const save = async () => {
    setBusy(true);
    setStatus('');
    try {
      await upsertArtifact(store, artifact);
      onSaved?.(artifact);
      setStatus('Saved on this device.');
    } catch (error) { setStatus(`Could not save: ${error instanceof Error ? error.message : String(error)}`); }
    finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <TextInput testID="artifact-title" value={artifact.title} onChangeText={changeTitle} accessibilityLabel="Artifact title" placeholder="Title" placeholderTextColor={colors.textMuted}
        style={[styles.titleInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
      <View style={styles.toolbar}>
        <Button title="Undo" size="small" variant="outline" onPress={undo} disabled={!canUndoArtifact(history)} testID="artifact-undo" />
        <Button title="Redo" size="small" variant="outline" onPress={redo} disabled={!canRedoArtifact(history)} testID="artifact-redo" />
        <Button title={preview ? 'Edit' : 'Preview'} size="small" variant="outline" onPress={() => setPreview((shown) => !shown)} testID="artifact-preview-toggle" />
        <Button title="Export HTML" size="small" variant="outline" onPress={exportHtml} testID="artifact-export" />
        <Button title={busy ? 'Saving…' : 'Save'} size="small" loading={busy} disabled={busy} onPress={() => { void save(); }} testID="artifact-save" />
      </View>
      {preview ? <ArtifactPreview artifact={artifact} /> : null}
      {!preview && artifact.kind === 'doc' && <DocEditor artifact={artifact} colors={colors} onChange={edit} />}
      {!preview && artifact.kind === 'sheet' && <SheetEditor artifact={artifact} colors={colors} onChange={edit} />}
      {!preview && artifact.kind === 'slides' && <SlidesEditor artifact={artifact} colors={colors} onChange={edit} />}
      {!preview && artifact.kind === 'dashboard' && <DashboardEditor artifact={artifact} colors={colors} onChange={edit} />}
      {!!status && <Text testID="artifact-status" accessibilityLiveRegion="polite" style={[styles.status, { color: colors.textSecondary }]}>{status}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  titleInput: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget, ...TYPOGRAPHY.h3 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  group: { gap: SPACING.sm },
  row: { gap: SPACING.xs },
  cardRow: { gap: SPACING.xs, padding: SPACING.sm, borderWidth: 1, borderRadius: 8 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: SIZES.touchTarget, ...TYPOGRAPHY.body },
  headingInput: { ...TYPOGRAPHY.h3 },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  sheetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  cell: { borderWidth: 1, borderRadius: 6, padding: SPACING.xs, minWidth: 96, minHeight: SIZES.touchTarget, flexGrow: 1 },
  metricRow: { flexDirection: 'row', gap: SPACING.xs },
  flex: { flex: 1 },
  unit: { width: 96 },
  preview: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  previewTitle: { ...TYPOGRAPHY.h2 },
  previewHeading: { ...TYPOGRAPHY.h3 },
  previewSlide: { gap: SPACING.xxs, marginTop: SPACING.xs },
  status: { ...TYPOGRAPHY.bodySmall },
});

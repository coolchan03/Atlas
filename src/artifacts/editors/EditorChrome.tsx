/**
 * The parts every editor shares: the file name, Save, the version history (view, compare, restore), export and share, and
 * the optional "Ask about selection". Each editor draws its own body inside. Every action works without AI; asking only
 * sends the selected text, never the whole file.
 */
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import { go } from '../../shell/destinations';
import { useArtifacts } from '../store';
import { exportArtifact } from '../export';
import { chooseDocumentLook } from '../../services/documentLook';
import { RevisionComparison } from '../RevisionComparison';
import { ArtifactSourceLink } from '../ArtifactSourceLink';
import { isPublicPinSource, livePinScope } from '../../pins/privacy';
import { askAboutSelectionStarter, isDirty, loadNewest, restoreVersion, saveAsNewest, saveEditor, SaveConflict, type EditorState } from '../editorSession';
import type { EditorKind } from '../library';
import { useEditorUnsavedInPane } from './paneUnsaved';
import { shareCopy } from './shareCopy';
import type { WidgetViewProps } from '../../widgets/host/types';

export const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', windows: 'Consolas', default: 'monospace' });

export function ToolButton({ icon, label, onPress, disabled, active, testID, text }: { icon?: string; label: string; onPress: () => void; disabled?: boolean; active?: boolean; testID?: string; text?: string }) {
  const { colors } = useTheme();
  const color = disabled ? colors.textMuted : active ? colors.primary : colors.text;
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: !!active }}
      onPress={onPress} disabled={disabled} hitSlop={6}
      style={[styles.tool, { borderColor: active ? colors.primary : colors.border, minHeight: SIZES.pointerTarget }]}>
      {icon ? <Icon name={icon} size={SIZES.icon.sm} color={color} /> : null}
      {text ? <Text style={[styles.toolText, { color }]}>{text}</Text> : null}
    </TouchableOpacity>
  );
}

interface ChromeProps extends WidgetViewProps<EditorState> {
  kind: EditorKind;
  /** The current selection as text, for "Ask about selection" ('' when nothing is selected). */
  selection: string;
  /** Editor-specific buttons, shown after the shared ones. */
  tools?: React.ReactNode;
  children: React.ReactNode;
}

/** Save, restore, export and share for one open file. Kept apart from the layout so each stays small. */
function useFileActions({ state, setState, markSaved }: Pick<ChromeProps, 'state' | 'setState' | 'markSaved'>) {
  const artifact = useArtifacts((s) => (state.artifactId ? s.artifacts.find((a) => a.id === state.artifactId) : undefined));
  const [busy, setBusy] = useState(false);
  const latestId = artifact?.revisions.at(-1)?.id;
  const dirty = isDirty(state);
  const settle = (fn: (s: EditorState) => EditorState) => {
    try { setState(fn(state), { dirty: false }); markSaved(); }
    catch (e) { Alert.alert('Could not save', (e as Error).message); }
  };
  const save = () => {
    try { setState(saveEditor(state), { dirty: false }); markSaved(); }
    catch (e) {
      if (!(e instanceof SaveConflict)) { Alert.alert('Could not save', (e as Error).message); return; }
      Alert.alert('A newer version was saved elsewhere', 'Save yours as the newest version (the other one stays in the history), or load the newer one and lose these edits.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Load newer version', style: 'destructive', onPress: () => settle(loadNewest) },
        { text: 'Save mine as newest', onPress: () => settle(saveAsNewest) },
      ]);
    }
  };
  const restore = () => Alert.alert('Restore this version?', 'It becomes the newest version. Every earlier version stays in the history.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Restore', onPress: () => { try { setState(restoreVersion(state, state.viewing!), { dirty: false }); markSaved(); } catch (e) { Alert.alert('Could not restore', (e as Error).message); } } },
  ]);
  const doExport = async (word: boolean) => {
    if (!artifact || dirty || busy) return;
    const look = word ? await chooseDocumentLook() : 'plain';
    if (!look) return;
    setBusy(true);
    try {
      const path = await exportArtifact(artifact, state.viewing ?? latestId ?? '', { word, look });
      Alert.alert('Export saved', `${path}\n\nThis is a separate copy in your Atlantis workspace folder.`);
    } catch (e) { Alert.alert('Export failed', (e as Error).message); } finally { setBusy(false); }
  };
  const share = () => {
    if (!artifact) return;
    const rev = artifact.revisions.find((r) => r.id === (state.viewing ?? latestId));
    if (!rev || (artifact.source && !isPublicPinSource(artifact.source.conversationId, livePinScope()))) { Alert.alert('Cannot share', 'This version or the chat it came from is protected.'); return; }
    Alert.alert('Share a copy?', 'This version leaves Atlantis through the system share sheet.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Share', onPress: () => { void shareCopy(artifact.title, rev.text).then((outcome) => { if (outcome.error) Alert.alert('Could not share', outcome.error); }); } },
    ]);
  };
  const canSave = !busy && dirty && !!state.title.trim() && !!state.text.trim();
  return { artifact, busy, dirty, latestId, canSave, save, restore, doExport, share };
}

function VersionBar({ revisions, current, latestId, onPick }: { revisions: Array<{ id: string }>; current?: string; latestId?: string; onPick: (id?: string) => void }) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" style={styles.versions} contentContainerStyle={styles.row} accessibilityLabel="Versions">
      <Text style={[styles.meta, { color: colors.textMuted }]}>Versions</Text>
      {revisions.map((r, i) => {
        const selected = current === r.id;
        return (
          <TouchableOpacity key={r.id} testID={`artifact-version-${i + 1}`} accessibilityRole="button" accessibilityLabel={`Version ${i + 1}`} accessibilityState={{ selected }}
            onPress={() => onPick(r.id === latestId ? undefined : r.id)} style={styles.version}>
            <Text style={{ color: selected ? colors.primary : colors.textMuted }}>v{i + 1}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

function HistoryPanel({ text, latest, mono, dirty, onRestore, onClose }: { text: string; latest: string; mono: boolean; dirty: boolean; onRestore: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  const [comparing, setComparing] = useState(false);
  return (
    <View style={styles.history} testID="editor-history">
      <View style={[styles.row, styles.wrapRow, styles.noShrink]}>
        <Text style={[styles.meta, styles.flex, { color: colors.textSecondary }]}>An earlier version, read only.</Text>
        <ToolButton text="Compare with latest" label="Compare with latest" testID="artifact-compare" onPress={() => setComparing(true)} />
        <ToolButton text="Restore" label="Restore as the newest version" testID="artifact-restore" disabled={dirty} onPress={onRestore} />
        <ToolButton text="Back to editing" label="Back to editing" testID="editor-history-close" onPress={onClose} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" style={[styles.readOnly, { borderColor: colors.border }]}>
        <Text selectable style={[styles.readText, mono && styles.mono, { color: colors.text }]}>{text}</Text>
      </ScrollView>
      {comparing && <RevisionComparison older={text} latest={latest} onClose={() => setComparing(false)} />}
    </View>
  );
}

/** Inline: just the name, an unsaved mark and Save, so the card stays small. */
function CompactChrome({ title, dirty, canSave, onSave, children }: { title: string; dirty: boolean; canSave: boolean; onSave: () => void; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.compact}>
      <View style={styles.row}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{`${title || 'Untitled'}${dirty ? ' · unsaved' : ''}`}</Text>
        <ToolButton icon="save" label="Save" testID="artifact-save-compact" onPress={onSave} disabled={!canSave} />
      </View>
      {children}
    </View>
  );
}

function savedLabel(dirty: boolean, saved: boolean): string {
  if (dirty) return 'Unsaved changes';
  return saved ? 'Saved' : 'New file';
}

const fileLabel = (title: string, kind: EditorKind): string => title.trim() || `Untitled ${kind === 'sheet' ? 'spreadsheet' : kind}`;

export function EditorChrome({ state, setState, markSaved, compact, kind, selection, tools, children }: ChromeProps) {
  const { colors } = useTheme();
  const f = useFileActions({ state, setState, markSaved });
  useEditorUnsavedInPane(f.dirty, fileLabel(state.title, kind));
  const viewing = state.viewing ? f.artifact?.revisions.find((r) => r.id === state.viewing) : undefined;
  const ask = () => go('Chat', { starter: askAboutSelectionStarter(state.title, kind, selection) });
  const textFile = state.format === 'markdown' || state.format === 'text';

  if (compact) return <CompactChrome title={state.title} dirty={f.dirty} canSave={f.canSave} onSave={f.save}>{children}</CompactChrome>;

  return (
    <View style={styles.wrap}>
      <View style={[styles.row, styles.noShrink]}>
        <TextInput value={state.title} onChangeText={(t) => setState((s) => ({ ...s, title: t }), { dirty: true })} maxLength={100}
          placeholder="File name" placeholderTextColor={colors.textMuted} accessibilityLabel="File name" testID="artifact-title" editable={!viewing}
          style={[styles.title, { color: colors.text, borderColor: colors.border }]} />
        <Text style={[styles.meta, { color: f.dirty ? colors.warning : colors.textMuted }]} testID="editor-saved-state">{savedLabel(f.dirty, !!f.artifact)}</Text>
        <ToolButton icon="save" text="Save" label="Save" testID="artifact-save" onPress={f.save} disabled={!f.canSave} />
      </View>
      {!!f.artifact && <ArtifactSourceLink source={f.artifact.source} />}
      {!!f.artifact && <VersionBar revisions={f.artifact.revisions} current={state.viewing ?? f.latestId} latestId={f.latestId} onPick={(id) => setState((s) => ({ ...s, viewing: id }))} />}
      <View style={[styles.row, styles.wrapRow, styles.noShrink]}>
        {tools}
        {!!f.artifact && <ToolButton icon="download" label="Export a copy in its own format" text="Export" testID="editor-export" disabled={f.busy || f.dirty} onPress={() => { void f.doExport(false); }} />}
        {!!f.artifact && textFile && <ToolButton icon="file-text" label="Export as Word" text="Word" testID="editor-export-word" disabled={f.busy || f.dirty} onPress={() => { void f.doExport(true); }} />}
        {!!f.artifact && <ToolButton icon="share-2" label="Share a copy" testID="artifact-share" disabled={f.busy || f.dirty} onPress={f.share} />}
        <ToolButton icon="message-circle" label="Ask about the selection" text="Ask" testID="editor-ask" disabled={!selection.trim()} onPress={ask} />
      </View>
      {f.dirty && !!f.artifact && <Text style={[styles.meta, styles.noShrink, { color: colors.textMuted }]}>Save before exporting or sharing.</Text>}
      {viewing
        ? <HistoryPanel text={viewing.text} latest={f.artifact?.revisions.at(-1)?.text ?? ''} mono={kind !== 'document'} dirty={f.dirty} onRestore={f.restore} onClose={() => setState((s) => ({ ...s, viewing: undefined }))} />
        : children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm, flex: 1, minHeight: 0 },
  compact: { gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexShrink: 0 },
  wrapRow: { flexWrap: 'wrap', flexShrink: 0 },
  noShrink: { flexShrink: 0 },
  flex: { flex: 1 },
  name: { ...TYPOGRAPHY.label, flex: 1 },
  title: { ...TYPOGRAPHY.h3, flex: 1, minWidth: 120, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  meta: { ...TYPOGRAPHY.meta },
  versions: { flexGrow: 0 },
  version: { paddingHorizontal: SPACING.sm, minHeight: SIZES.pointerTarget, justifyContent: 'center' },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, minWidth: SIZES.pointerTarget, justifyContent: 'center' },
  toolText: { ...TYPOGRAPHY.bodySmall },
  history: { gap: SPACING.sm, flex: 1, minHeight: 0 },
  readOnly: { flex: 1, minHeight: 120, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, padding: SPACING.sm },
  readText: { ...TYPOGRAPHY.body },
  mono: { fontFamily: MONO },
});

/**
 * The parts every editor shares: the file name, Save, the version history (view, compare, restore), export and share, and
 * the optional "Ask about selection". Each editor draws its own body inside. Every action works without AI; asking only
 * sends the selected text, never the whole file.
 */
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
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
import { askAboutSelectionStarter, isDirty, restoreVersion, saveEditor, type EditorState } from '../editorSession';
import type { EditorKind } from '../library';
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

export function EditorChrome({ state, setState, markSaved, compact, kind, selection, tools, children }: ChromeProps) {
  const { colors } = useTheme();
  const artifact = useArtifacts((s) => (state.artifactId ? s.artifacts.find((a) => a.id === state.artifactId) : undefined));
  const [busy, setBusy] = useState(false);
  const [comparing, setComparing] = useState(false);
  const dirty = isDirty(state);
  const viewing = state.viewing ? artifact?.revisions.find((r) => r.id === state.viewing) : undefined;
  const latestId = artifact?.revisions.at(-1)?.id;

  const save = () => {
    try { setState(saveEditor(state), { dirty: false }); markSaved(); }
    catch (e) { Alert.alert('Could not save', (e as Error).message); }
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
      { text: 'Share', onPress: () => { Share.share({ title: artifact.title, message: rev.text }).catch(() => undefined); } },
    ]);
  };
  const ask = () => go('Chat', { starter: askAboutSelectionStarter(state.title, kind, selection) });

  if (compact) {
    return (
      <View style={styles.compact}>
        <View style={styles.row}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{state.title || 'Untitled'}{dirty ? ' · unsaved' : ''}</Text>
          <ToolButton icon="save" label="Save" testID="artifact-save" onPress={save} disabled={!dirty || !state.title.trim() || !state.text.trim()} />
        </View>
        {children}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <TextInput value={state.title} onChangeText={(t) => setState((s) => ({ ...s, title: t }), { dirty: true })} maxLength={100}
          placeholder="File name" placeholderTextColor={colors.textMuted} accessibilityLabel="File name" testID="artifact-title" editable={!viewing}
          style={[styles.title, { color: colors.text, borderColor: colors.border }]} />
        <Text style={[styles.meta, { color: dirty ? colors.warning : colors.textMuted }]} testID="editor-saved-state">
          {dirty ? 'Unsaved changes' : artifact ? 'Saved' : 'New file'}
        </Text>
        <ToolButton icon="save" text="Save" label="Save" testID="artifact-save" onPress={save} disabled={busy || !dirty || !state.title.trim() || !state.text.trim()} />
      </View>
      {!!artifact && <ArtifactSourceLink source={artifact.source} />}
      {!!artifact && (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" style={styles.versions} contentContainerStyle={styles.row} accessibilityLabel="Versions">
          <Text style={[styles.meta, { color: colors.textMuted }]}>Versions</Text>
          {artifact.revisions.map((r, i) => {
            const current = (state.viewing ?? latestId) === r.id;
            return (
              <TouchableOpacity key={r.id} testID={`artifact-version-${i + 1}`} accessibilityRole="button" accessibilityLabel={`Version ${i + 1}`} accessibilityState={{ selected: current }}
                onPress={() => setState((s) => ({ ...s, viewing: r.id === latestId ? undefined : r.id }))} style={styles.version}>
                <Text style={{ color: current ? colors.primary : colors.textMuted }}>v{i + 1}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
      <View style={[styles.row, styles.wrapRow]}>
        {tools}
        {!!artifact && <ToolButton icon="download" label="Export a copy in its own format" text="Export" testID="editor-export" disabled={busy || dirty} onPress={() => { void doExport(false); }} />}
        {!!artifact && (state.format === 'markdown' || state.format === 'text') && <ToolButton icon="file-text" label="Export as Word" text="Word" testID="editor-export-word" disabled={busy || dirty} onPress={() => { void doExport(true); }} />}
        {!!artifact && <ToolButton icon="share-2" label="Share a copy" testID="artifact-share" disabled={busy || dirty} onPress={share} />}
        <ToolButton icon="message-circle" label="Ask about the selection" text="Ask" testID="editor-ask" disabled={!selection.trim()} onPress={ask} />
      </View>
      {dirty && !!artifact && <Text style={[styles.meta, { color: colors.textMuted }]}>Save before exporting or sharing.</Text>}
      {viewing ? (
        <View style={styles.history} testID="editor-history">
          <View style={[styles.row, styles.wrapRow]}>
            <Text style={[styles.meta, styles.flex, { color: colors.textSecondary }]}>An earlier version, read only.</Text>
            <ToolButton text="Compare with latest" label="Compare with latest" testID="artifact-compare" onPress={() => setComparing(true)} />
            <ToolButton text="Restore" label="Restore as the newest version" testID="artifact-restore" disabled={dirty} onPress={restore} />
            <ToolButton text="Back to editing" label="Back to editing" testID="editor-history-close" onPress={() => setState((s) => ({ ...s, viewing: undefined }))} />
          </View>
          <ScrollView style={[styles.readOnly, { borderColor: colors.border }]}>
            <Text selectable style={[styles.readText, { color: colors.text, fontFamily: kind === 'document' ? undefined : MONO }]}>{viewing.text}</Text>
          </ScrollView>
          {comparing && <RevisionComparison older={viewing.text} latest={artifact?.revisions.at(-1)?.text ?? ''} onClose={() => setComparing(false)} />}
        </View>
      ) : children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm, flex: 1, minHeight: 0 },
  compact: { gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  wrapRow: { flexWrap: 'wrap' },
  flex: { flex: 1 },
  name: { ...TYPOGRAPHY.label, flex: 1 },
  title: { ...TYPOGRAPHY.h3, flex: 1, minWidth: 120, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  meta: { ...TYPOGRAPHY.meta },
  versions: { flexGrow: 0 },
  version: { paddingHorizontal: SPACING.sm, minHeight: SIZES.pointerTarget, justifyContent: 'center' },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, minWidth: SIZES.pointerTarget, justifyContent: 'center' },
  toolText: { ...TYPOGRAPHY.bodySmall },
  history: { gap: SPACING.sm, flex: 1, minHeight: 0 },
  readOnly: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, padding: SPACING.sm, maxHeight: 520 },
  readText: { ...TYPOGRAPHY.body },
});

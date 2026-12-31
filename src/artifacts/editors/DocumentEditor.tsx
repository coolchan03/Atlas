/**
 * Document editor: write and format Markdown or plain text directly, with a readable preview. Bold, italic, headings,
 * lists, links and code come from the toolbar and act on the selection. With room (a wide tab or tablet pane) the editor
 * and the preview sit side by side; on a phone they switch. HTML files are edited as source and previewed as text, never
 * run as a page. No AI is needed for any of it.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import { MarkdownText } from '../../components/MarkdownText';
import { EditorChrome, ToolButton } from './EditorChrome';
import { useEditorSelection, type EditorState } from '../editorSession';
import { insertLink, readingMinutes, toggleHeading, toggleList, toggleWrap, wordCount, type Edit, type Sel } from '../textEdit';
import { PromptSheet } from './PromptSheet';
import type { WidgetViewProps } from '../../widgets/host/types';

/** At least this wide before the editor and preview share the space. */
const SPLIT_MIN = 760;
type Mode = 'edit' | 'preview' | 'split';

export function DocumentPreview({ text, format }: { text: string; format: EditorState['format'] }) {
  const { colors } = useTheme();
  if (!text.trim()) return <Text style={[styles.empty, { color: colors.textMuted }]}>Nothing to preview yet.</Text>;
  return format === 'markdown'
    ? <View testID="document-preview"><MarkdownText offlineOnly>{text}</MarkdownText></View>
    : <Text testID="document-preview" selectable style={[styles.plain, { color: colors.text }]}>{text}</Text>;
}

export function DocumentEditor(props: WidgetViewProps<EditorState>) {
  const { state, setState, compact, instanceId } = props;
  const { colors } = useTheme();
  const [sel, setSel] = useState<Sel>({ start: 0, end: 0 });
  const [width, setWidth] = useState(0);
  const [mode, setMode] = useState<Mode>('edit');
  const [linking, setLinking] = useState(false);
  const markdown = state.format === 'markdown';
  const canSplit = !compact && width >= SPLIT_MIN;
  const shown: Mode = mode === 'split' && !canSplit ? 'edit' : mode;
  const selection = state.text.slice(sel.start, sel.end);
  const stats = useMemo(() => ({ words: wordCount(state.text), minutes: readingMinutes(state.text) }), [state.text]);

  const setText = (text: string) => setState((s) => ({ ...s, text }), { dirty: true });
  const apply = (fn: (text: string, s: Sel) => Edit) => {
    const out = fn(state.text, sel);
    setText(out.text);
    setSel(out.selection);
  };
  const onSelection = (s: Sel) => {
    setSel(s);
    useEditorSelection.getState().set({ instanceId, title: state.title, kind: 'document' }, state.text.slice(s.start, s.end));
  };

  const tools = (
    <>
      {markdown && (
        <>
          <ToolButton icon="bold" label="Bold" testID="doc-bold" onPress={() => apply((t, s) => toggleWrap(t, s, '**'))} />
          <ToolButton icon="italic" label="Italic" testID="doc-italic" onPress={() => apply((t, s) => toggleWrap(t, s, '_'))} />
          <ToolButton text="H1" label="Heading 1" testID="doc-h1" onPress={() => apply((t, s) => toggleHeading(t, s, 1))} />
          <ToolButton text="H2" label="Heading 2" testID="doc-h2" onPress={() => apply((t, s) => toggleHeading(t, s, 2))} />
          <ToolButton icon="list" label="Bulleted list" testID="doc-bullets" onPress={() => apply((t, s) => toggleList(t, s, false))} />
          <ToolButton text="1." label="Numbered list" testID="doc-numbers" onPress={() => apply((t, s) => toggleList(t, s, true))} />
          <ToolButton icon="code" label="Code" testID="doc-code" onPress={() => apply((t, s) => toggleWrap(t, s, '`'))} />
          <ToolButton icon="link" label="Link" testID="doc-link" onPress={() => setLinking(true)} />
        </>
      )}
      <ToolButton icon="edit-3" label="Edit" testID="doc-mode-edit" active={shown === 'edit'} onPress={() => setMode('edit')} />
      <ToolButton icon="eye" text="Preview" label="Preview" testID="doc-mode-preview" active={shown === 'preview'} onPress={() => setMode('preview')} />
      {canSplit && <ToolButton icon="columns" label="Side by side" testID="doc-mode-split" active={shown === 'split'} onPress={() => setMode('split')} />}
    </>
  );

  const editor = (
    <TextInput value={state.text} onChangeText={setText} multiline maxLength={160000} selection={sel}
      onSelectionChange={(e) => onSelection(e.nativeEvent.selection)} placeholder="Start writing" placeholderTextColor={colors.textMuted}
      accessibilityLabel="Document text" testID="artifact-text" textAlignVertical="top" scrollEnabled
      style={[styles.input, compact ? styles.inputCompact : styles.inputFull, { color: colors.text, borderColor: colors.border }]} />
  );

  return (
    <View style={styles.fill} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      <EditorChrome {...props} kind="document" selection={selection} tools={tools}>
        {compact ? editor : (
          <View style={[styles.body, shown === 'split' && styles.split]}>
            {shown !== 'preview' && <View style={styles.pane}>{editor}</View>}
            {shown !== 'edit' && (
              <ScrollView keyboardShouldPersistTaps="handled" style={[styles.pane, styles.preview, { borderColor: colors.border }]} contentContainerStyle={styles.readable}>
                <DocumentPreview text={state.text} format={state.format} />
              </ScrollView>
            )}
          </View>
        )}
        {!compact && <Text style={[styles.meta, { color: colors.textMuted }]} testID="doc-stats">{`${stats.words} ${stats.words === 1 ? 'word' : 'words'}${stats.minutes ? ` · about ${stats.minutes} min to read` : ''}`}</Text>}
      </EditorChrome>
      <PromptSheet visible={linking} title="Add a link" label="Web address" placeholder="https://" confirm="Add link"
        onCancel={() => setLinking(false)} onSubmit={(url) => { apply((t, s) => insertLink(t, s, url)); setLinking(false); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  body: { flex: 1, minHeight: 0, gap: SPACING.sm },
  split: { flexDirection: 'row' },
  pane: { flex: 1, minWidth: 0 },
  input: { ...TYPOGRAPHY.body, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, padding: SPACING.sm },
  inputCompact: { minHeight: 96, maxHeight: 200 },
  inputFull: { flex: 1, minHeight: 120, minWidth: 0 },
  preview: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, minHeight: 120 },
  readable: { padding: SPACING.md, maxWidth: SIZES.readableColumn, width: '100%', alignSelf: 'center' },
  plain: { ...TYPOGRAPHY.body },
  empty: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta, flexShrink: 0 },
});

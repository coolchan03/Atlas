/**
 * Code editor: edit code directly in a monospaced editor with no autocorrect, find and replace, go to line, indent and
 * outdent, a line and column readout, and a numbered, coloured preview (the same code viewer chats use, folded when long).
 * Works without AI; "Ask" sends only the selected lines.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII } from '../../design/tokens';
import { CodeBlockView } from '../../components/codeView/CodeBlockView';
import { parseCodeInfo } from '../../components/codeView/codeInfo';
import { cleanLanguage } from '../model';
import { useArtifacts } from '../store';
import { EditorChrome, MONO, ToolButton } from './EditorChrome';
import { PromptSheet } from './PromptSheet';
import { useEditorSelection, type EditorState } from '../editorSession';
import { findAll, indentLines, lineAndColumn, offsetOfLine, replaceAll, replaceOne, type Sel } from '../textEdit';
import type { WidgetViewProps } from '../../widgets/host/types';

/** The language the viewer colours by: the saved one, else from the file name. */
export function codeLanguage(state: Pick<EditorState, 'language' | 'title'>): string {
  return state.language ?? (/\.[A-Za-z0-9]{1,6}$/.test(state.title.trim()) ? parseCodeInfo(state.title.trim()).language : 'text');
}

function FindReplace({ text, onReplace, onJump }: { text: string; onReplace: (next: string) => void; onJump: (s: Sel) => void }) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [index, setIndex] = useState(0);
  const hits = useMemo(() => findAll(text, query, matchCase), [text, query, matchCase]);
  const current = hits.length ? Math.min(index, hits.length - 1) : -1;
  const next = () => { if (!hits.length) return; const i = (current + 1) % hits.length; setIndex(i); onJump(hits[i]); };
  const input = [styles.find, { color: colors.text, borderColor: colors.border }];
  return (
    <View style={styles.findBox} testID="code-find">
      <View style={styles.row}>
        <TextInput value={query} onChangeText={(q) => { setQuery(q); setIndex(0); }} placeholder="Find" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Find" testID="code-find-query" autoCapitalize="none" autoCorrect={false} style={input} />
        <Text style={[styles.meta, { color: colors.textMuted }]} testID="code-find-count">{query ? `${current + 1 > 0 ? current + 1 : 0} of ${hits.length}` : ''}</Text>
        <ToolButton icon="arrow-down" label="Next match" testID="code-find-next" disabled={!hits.length} onPress={next} />
        <ToolButton text="Aa" label="Match case" testID="code-find-case" active={matchCase} onPress={() => setMatchCase((v) => !v)} />
      </View>
      <View style={styles.row}>
        <TextInput value={replacement} onChangeText={setReplacement} placeholder="Replace with" placeholderTextColor={colors.textMuted}
          accessibilityLabel="Replace with" testID="code-replace-text" autoCapitalize="none" autoCorrect={false} style={input} />
        <ToolButton text="Replace" label="Replace this match" testID="code-replace-one" disabled={current < 0} onPress={() => onReplace(replaceOne(text, { query, replacement, matchCase }, current))} />
        <ToolButton text="All" label="Replace every match" testID="code-replace-all" disabled={!hits.length} onPress={() => onReplace(replaceAll(text, { query, replacement, matchCase }).text)} />
      </View>
    </View>
  );
}

export function CodeEditor(props: WidgetViewProps<EditorState>) {
  const { state, setState, compact, instanceId } = props;
  const { colors } = useTheme();
  const [sel, setSel] = useState<Sel>({ start: 0, end: 0 });
  const [preview, setPreview] = useState(false);
  const [finding, setFinding] = useState(false);
  const [goingTo, setGoingTo] = useState(false);
  const [naming, setNaming] = useState(false);
  const language = codeLanguage(state);
  const pos = lineAndColumn(state.text, sel.start);
  const lineCount = state.text ? state.text.split('\n').length : 0;

  const setText = (text: string) => setState((s) => ({ ...s, text }), { dirty: true });
  const onSelection = (s: Sel) => {
    setSel(s);
    useEditorSelection.getState().set({ instanceId, title: state.title, kind: 'code' }, state.text.slice(s.start, s.end));
  };
  const indent = (outdent: boolean) => { const out = indentLines(state.text, sel, { outdent }); setText(out.text); setSel(out.selection); };

  if (compact && !preview) {
    return (
      <EditorChrome {...props} kind="code" selection="">
        <CodeBlockView code={state.text || ' '} info={`${language}${state.title ? ` title=${state.title}` : ''}`} saveable={false} />
      </EditorChrome>
    );
  }

  const tools = (
    <>
      <ToolButton icon="search" label="Find and replace" testID="code-find-toggle" active={finding} onPress={() => setFinding((v) => !v)} />
      <ToolButton icon="corner-down-right" label="Go to line" testID="code-goto" onPress={() => setGoingTo(true)} />
      <ToolButton icon="chevrons-right" label="Indent" testID="code-indent" onPress={() => indent(false)} />
      <ToolButton icon="chevrons-left" label="Outdent" testID="code-outdent" onPress={() => indent(true)} />
      <ToolButton icon="eye" text="Preview" label="Preview" testID="code-preview-toggle" active={preview} onPress={() => setPreview((v) => !v)} />
      <ToolButton icon="type" text={language} label={`Language: ${language}. Change`} testID="code-language" onPress={() => setNaming(true)} />
    </>
  );

  return (
    <View style={styles.fill}>
      <EditorChrome {...props} kind="code" selection={state.text.slice(sel.start, sel.end)} tools={tools}>
        {finding && <FindReplace text={state.text} onReplace={setText} onJump={setSel} />}
        {preview ? (
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.fill} testID="artifact-code-preview">
            <CodeBlockView code={state.text || ' '} info={`${language}${/\.[A-Za-z0-9]{1,6}$/.test(state.title.trim()) ? ` title=${state.title.trim()}` : ''}`} saveable={false} />
          </ScrollView>
        ) : (
          <TextInput value={state.text} onChangeText={setText} multiline maxLength={160000} selection={sel}
            onSelectionChange={(e) => onSelection(e.nativeEvent.selection)} autoCapitalize="none" autoCorrect={false} spellCheck={false}
            placeholder="Write or paste code" placeholderTextColor={colors.textMuted} accessibilityLabel="Code" testID="artifact-text" textAlignVertical="top"
            style={[styles.input, { color: colors.text, borderColor: colors.border, fontFamily: MONO }]} />
        )}
        <Text style={[styles.meta, { color: colors.textMuted }]} testID="code-status">{`Line ${pos.line}, column ${pos.column} · ${lineCount} ${lineCount === 1 ? 'line' : 'lines'} · ${language}`}</Text>
      </EditorChrome>
      <PromptSheet visible={goingTo} title="Go to line" label="Line number" placeholder={`1 to ${Math.max(1, lineCount)}`} confirm="Go"
        onCancel={() => setGoingTo(false)}
        onSubmit={(v) => {
          const n = Number(v);
          if (!Number.isInteger(n) || n < 1) throw new Error('Enter a whole line number, 1 or more.');
          const at = offsetOfLine(state.text, n);
          setPreview(false); setSel({ start: at, end: at }); setGoingTo(false);
        }} />
      <PromptSheet visible={naming} title="Language" label="Language" initial={state.language ?? ''} placeholder="for example python" confirm="Set"
        hint="Picks the colouring and the export file type. Leave empty to use the file name." allowEmpty onCancel={() => setNaming(false)}
        onSubmit={(v) => {
          const lang = v ? cleanLanguage(v) : undefined;
          if (v && !lang) throw new Error('Use a plain language name, such as python or typescript.');
          setState((s) => ({ ...s, language: lang }));
          if (state.artifactId) useArtifacts.getState().setLanguage(state.artifactId, lang);
          setNaming(false);
        }} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  findBox: { gap: SPACING.xs },
  find: { ...TYPOGRAPHY.bodySmall, flex: 1, borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  input: { ...TYPOGRAPHY.bodySmall, flex: 1, minHeight: 280, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, padding: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
});

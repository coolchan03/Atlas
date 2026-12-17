import React, { useMemo, useState } from 'react';
import { Alert, Clipboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { COLLAPSE_OVER, COLLAPSED_LINES, matchingLines, parseCodeInfo, tokenizeLine, type TokenKind } from './codeInfo';
import { openCodeInEditor, saveCodeToArtifacts, savedCodeFor } from './saveCode';
import { useArtifacts } from '../../artifacts/store';
import { RevisionComparison } from '../../artifacts/RevisionComparison';
import { currentTarget } from '../../platform/featureSupport';
import type { PresentationMode } from '../../windowsHost/workspacePresentation';

/**
 * Code in a reply: a header with the file name and language, numbered and coloured lines, and Copy, Save, Find and Show all. A long
 * block starts folded. Save keeps it in Artifacts, where it can be edited, compared with earlier versions and exported; saving the
 * same file from the same chat again adds a version. Compare shows what this block changes against the saved version.
 * `saveable` is false where the code already is an artifact (the Artifacts preview). In the Windows app a block can also be docked
 * beside the chat, expanded, or opened as a tab.
 */
export function CodeBlockView({ code, info, textStyle, saveable = true }: { code: string; info?: string; textStyle?: StyleProp<TextStyle>; saveable?: boolean }) {
  const { colors } = useTheme();
  const { language, fileName } = useMemo(() => parseCodeInfo(info), [info]);
  const lines = useMemo(() => code.split('\n'), [code]);
  const long = lines.length > COLLAPSE_OVER;
  const [open, setOpen] = useState(!long);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [comparing, setComparing] = useState(false);
  const title = fileName ?? `${language} code`;
  const { saved, savedText, canCompare } = useSavedCode(title, code, saveable);
  const hits = useMemo(() => new Set(matchingLines(lines, query)), [lines, query]);
  const shown = open || finding ? lines : lines.slice(0, COLLAPSED_LINES);
  const save = () => {
    try { saveCodeToArtifacts({ code, title, language }, true); }
    catch (e) { Alert.alert('Cannot save code', (e as Error).message); }
  };
  const edit = () => {
    try { openCodeInEditor({ code, title, language }, saved?.id); }
    catch (e) { Alert.alert('Cannot open the editor', (e as Error).message); }
  };
  // Windows (spec part 11): the same block docked beside the chat, expanded over it, or saved and opened as a tab.
  const present = (mode: PresentationMode) => {
    try {
      const artifactId = mode === 'tab' ? saveCodeToArtifacts({ code, title, language }) : undefined;
      // Loaded on use, so code blocks on phones and tablets never pull in the desktop workspace.
      const { presentItem } = require('../../windowsHost/workspacePresentation') as typeof import('../../windowsHost/workspacePresentation');
      presentItem({ kind: artifactId ? 'artifact' : 'code', title, code, info, artifactId }, mode);
    } catch (e) { Alert.alert('Cannot open code in a tab', (e as Error).message); }
  };
  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID="code-view">
      <View style={styles.header}>
        <Text style={[styles.meta, styles.flex, { color: colors.textMuted }]} numberOfLines={1} testID="code-view-title">
          {`${fileName ? `${fileName} · ` : ''}${language} · ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`}
        </Text>
        <Action label={copied ? 'Copied' : 'Copy code'} id="copy-code-copy-code" color={copied ? colors.primary : colors.textMuted} onPress={() => { Clipboard.setString(code); setCopied(true); }} />
        {saveable && <Action label={saved ? 'Save version' : 'Save'} id="code-view-save" color={colors.textMuted} onPress={save} />}
        {canCompare && <Action label="Compare" id="code-view-compare" color={colors.textMuted} onPress={() => setComparing(true)} />}
        {saveable && <Action label="Edit" id="code-view-edit" color={colors.textMuted} onPress={edit} />}
        <Action label={finding ? 'Close find' : 'Find'} id="code-view-find" color={colors.textMuted} onPress={() => { setFinding(!finding); setQuery(''); }} />
        {saveable && currentTarget() === 'windows' && (
          <>
            <Action label="Dock" id="code-view-dock" color={colors.textMuted} onPress={() => present('docked')} />
            <Action label="Expand" id="code-view-full" color={colors.textMuted} onPress={() => present('expanded')} />
            <Action label="Open in a tab" id="code-view-tab" color={colors.textMuted} onPress={() => present('tab')} />
          </>
        )}
      </View>
      {finding && <FindRow query={query} setQuery={setQuery} hits={hits.size} />}
      <CodeLines lines={shown} total={lines.length} language={language} hits={hits} textStyle={textStyle} />
      {comparing && savedText !== undefined && (
        <RevisionComparison older={savedText} latest={code} title="Compare with saved version" onClose={() => setComparing(false)} />
      )}
      {long && !finding && (
        <Action label={open ? 'Show less' : `Show all ${lines.length} lines`} id="code-view-expand" color={colors.primary} onPress={() => setOpen(!open)} />
      )}
    </View>
  );
}

/** The saved code artifact for this file from the open chat, and whether this block differs from its latest version. */
function useSavedCode(title: string, code: string, saveable: boolean) {
  useArtifacts((st) => st.artifacts); // re-render when a save adds the version Compare reads
  const saved = saveable ? savedCodeFor(title) : undefined;
  const savedText = saved?.revisions[saved.revisions.length - 1]?.text;
  return { saved, savedText, canCompare: savedText !== undefined && savedText !== code };
}

function FindRow({ query, setQuery, hits }: { query: string; setQuery: (q: string) => void; hits: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <TextInput value={query} onChangeText={setQuery} placeholder="Find in code" placeholderTextColor={colors.textMuted} autoFocus
        style={[styles.find, styles.flex, { color: colors.text, borderColor: colors.border }]} testID="code-view-query" accessibilityLabel="Find in code" />
      <Text style={[styles.meta, { color: colors.textMuted }]} testID="code-view-hits">{query.trim() ? `${hits} ${hits === 1 ? 'line' : 'lines'}` : ''}</Text>
    </View>
  );
}

/** Numbered, coloured lines; a wide line scrolls sideways. Matching lines from Find are marked. */
function CodeLines({ lines, total, language, hits, textStyle }: { lines: string[]; total: number; language: string; hits: Set<number>; textStyle?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const gutter = String(total).length;
  const tone: Record<TokenKind, string> = { plain: colors.text, keyword: colors.primary, string: colors.success, comment: colors.textMuted, number: colors.primary };
  return (
    <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
      <View>
        {lines.map((line, i) => (
          <Text key={i} selectable style={[textStyle, styles.line, hits.has(i + 1) && { backgroundColor: colors.surfaceHover }]} testID={hits.has(i + 1) ? 'code-view-hit' : undefined}>
            <Text style={{ color: colors.textMuted }}>{`${String(i + 1).padStart(gutter, ' ')}  `}</Text>
            {tokenizeLine(line, language).map((t, j) => <Text key={j} style={{ color: tone[t.kind] }}>{t.text}</Text>)}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
}

function Action({ label, id, color, onPress }: { label: string; id: string; color: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} testID={id} onPress={onPress}>
      <Text style={[styles.meta, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: SPACING.sm, marginVertical: SPACING.sm, gap: SPACING.xs },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.md },
  meta: { ...TYPOGRAPHY.meta },
  flex: { flex: 1 },
  find: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  line: { fontFamily: 'monospace', marginVertical: 0 },
});

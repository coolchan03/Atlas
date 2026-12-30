import React, { useMemo, useState } from 'react';
import { Alert, Clipboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { COLLAPSE_OVER, COLLAPSED_LINES, matchingLines, parseCodeInfo, tokenizeLine, type TokenKind } from './codeInfo';
import { openCodeInEditor, saveCodeToArtifacts, savedCodeFor } from './saveCode';
import { saveText, safeFileName } from '../../study/exportFiles';
import { useArtifacts } from '../../artifacts/store';
import { RevisionComparison } from '../../artifacts/RevisionComparison';
import { currentTarget } from '../../platform/featureSupport';
import { useReadingPrefs } from '../../chats/readingPrefs';
import type { PresentationMode } from '../../windowsHost/workspacePresentation';
import { usePhone } from '../../phone/usePhone';
import { PhoneActionSheet } from '../../phone/PhoneActionSheet';
import { PhoneWidgetFrame } from '../../phone/PhoneWidgetFrame';
import { askAbout, canAskHere, codeForAsk } from '../../phone/askAbout';

/**
 * Code in a reply: a header with the file name and language, numbered and coloured lines, and Copy, Save, Find and Show all. A long
 * block starts folded. Save keeps it in Artifacts, where it can be edited, compared with earlier versions and exported; saving the
 * same file from the same chat again adds a version. Compare shows what this block changes against the saved version.
 * `saveable` is false where the code already is an artifact (the Artifacts preview). In the Windows app a block can also be docked
 * beside the chat, expanded, or opened as a tab.
 */
export function CodeBlockView({ code, info, textStyle, saveable = true }: { code: string; info?: string; textStyle?: StyleProp<TextStyle>; saveable?: boolean }) {
  const { colors } = useTheme();
  const phone = usePhone();
  const { language, fileName } = useMemo(() => parseCodeInfo(info), [info]);
  const lines = useMemo(() => code.split('\n'), [code]);
  const long = lines.length > COLLAPSE_OVER;
  const [open, setOpen] = useState(!long);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [comparing, setComparing] = useState(false);
  const wrap = useReadingPrefs((s) => s.wrapCode);
  const title = fileName ?? `${language} code`;
  const { saved, savedText, canCompare } = useSavedCode(title, code, saveable);
  const hits = useMemo(() => new Set(matchingLines(lines, query)), [lines, query]);
  const askPart = askPartFor({ code, lines, hits: finding ? hits : undefined, language, saveable });
  const shown = open || finding ? lines : lines.slice(0, COLLAPSED_LINES);
  const save = () => {
    try { saveCodeToArtifacts({ code, title, language }, true); }
    catch (e) { Alert.alert('Cannot save code', (e as Error).message); }
  };
  const download = () => {
    const extension = fileName?.split('.').pop() ?? 'txt';
    saveText(safeFileName((fileName ?? `${language} code`).replace(/\.[^.]+$/, ''), extension), code)
      .catch((e: Error) => Alert.alert('Cannot save the file', e.message));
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
        <CodeHeaderActions wrap={wrap} onWrap={() => useReadingPrefs.getState().set({ wrapCode: !wrap })} phone={phone} title={title} saveable={saveable} saved={!!saved} canCompare={canCompare} finding={finding}
          onSave={save} onDownload={download} onEdit={edit} onPresent={present} onCompare={() => setComparing(true)} onFind={() => { setFinding(!finding); setQuery(''); }}
          askText={askPart} askMatches={finding && hits.size > 0} />
      </View>
      {finding && <FindRow query={query} setQuery={setQuery} hits={hits.size} />}
      <PhoneCodeLines framed={phone && long && !finding} askText={askPart} title={title} lines={lines} shown={shown} language={language} hits={hits} textStyle={textStyle} />
      {comparing && savedText !== undefined && (
        <RevisionComparison older={savedText} latest={code} title="Compare with saved version" onClose={() => setComparing(false)} />
      )}
      {long && !finding && !phone && (
        <Action label={open ? 'Show less' : `Show all ${lines.length} lines`} id="code-view-expand" color={colors.primary} onPress={() => setOpen(!open)} />
      )}
    </View>
  );
}

/** Save, Compare and Find: a row of links on a wide window; on a phone one button opens them in a sheet, so the header fits one line at any text size. */
function CodeHeaderActions(p: { wrap: boolean; onWrap: () => void; phone: boolean; title: string; saveable: boolean; saved: boolean; canCompare: boolean; finding: boolean; onSave: () => void; onDownload: () => void; onEdit: () => void; onPresent: (mode: PresentationMode) => void; onCompare: () => void; onFind: () => void; askText: string; askMatches?: boolean }) {
  const { colors } = useTheme();
  if (p.phone) {
    return (
      <PhoneActionSheet title={p.title} label="Code actions" testID="code-view-more" icon="more-horizontal" actions={[
        ...(p.saveable ? [{ id: 'save', label: p.saved ? 'Save version' : 'Save to artifacts', icon: 'save', onPress: p.onSave }] : []),
        { id: 'download', label: 'Save as a file', icon: 'download', onPress: p.onDownload },
        ...(p.saveable ? [{ id: 'edit', label: 'Edit in the code editor', icon: 'edit-2', onPress: p.onEdit }] : []),
        ...(p.canCompare ? [{ id: 'compare', label: 'Compare with saved version', icon: 'git-pull-request', onPress: p.onCompare }] : []),
        { id: 'find', label: p.finding ? 'Close find' : 'Find in code', icon: 'search', onPress: p.onFind },
        { id: 'wrap', label: p.wrap ? 'Stop wrapping lines' : 'Wrap long lines', icon: 'corner-down-left', onPress: p.onWrap },
        ...(p.askText && canAskHere() ? [{ id: 'ask', label: p.askMatches ? 'Ask about the matching lines' : 'Ask about this code', icon: 'message-circle', onPress: () => askAbout(p.askText), hint: 'Only this part goes into the message box' }] : []),
      ]} />
    );
  }
  return (
    <>
      {p.saveable && <Action label={p.saved ? 'Save version' : 'Save'} id="code-view-save" color={colors.textMuted} onPress={p.onSave} />}
      <Action label="Download" id="code-view-download" color={colors.textMuted} onPress={p.onDownload} />
      {p.canCompare && <Action label="Compare" id="code-view-compare" color={colors.textMuted} onPress={p.onCompare} />}
      {p.saveable && <Action label="Edit" id="code-view-edit" color={colors.textMuted} onPress={p.onEdit} />}
      <Action label={p.finding ? 'Close find' : 'Find'} id="code-view-find" color={colors.textMuted} onPress={p.onFind} />
      <Action label={p.wrap ? 'No wrap' : 'Wrap'} id="code-view-wrap" color={colors.textMuted} onPress={p.onWrap} />
      {p.saveable && currentTarget() === 'windows' && (
        <>
          <Action label="Dock" id="code-view-dock" color={colors.textMuted} onPress={() => p.onPresent('docked')} />
          <Action label="Expand" id="code-view-full" color={colors.textMuted} onPress={() => p.onPresent('expanded')} />
          <Action label="Open in a tab" id="code-view-tab" color={colors.textMuted} onPress={() => p.onPresent('tab')} />
        </>
      )}
    </>
  );
}

/** With Find open and lines matching, a question carries only those lines; otherwise only this block. */
function askPartFor({ code, lines, hits, language, saveable }: { code: string; lines: string[]; hits?: Set<number>; language: string; saveable: boolean }): string {
  if (!saveable) return ''; // not in a chat (the Artifacts preview)
  return hits?.size ? codeForAsk(lines.filter((_, i) => hits.has(i + 1)).join('\n'), language) : codeForAsk(code, language);
}

/** The lines in the chat. On a phone a long block shows its first lines; Open shows all of it in a sheet, then full screen. */
function PhoneCodeLines({ framed, askText, title, lines, shown, language, hits, textStyle }: { framed: boolean; askText?: string; title: string; lines: string[]; shown: string[]; language: string; hits: Set<number>; textStyle?: StyleProp<TextStyle> }) {
  const inline = <CodeLines lines={shown} total={lines.length} language={language} hits={hits} textStyle={textStyle} />;
  if (!framed) return inline;
  return (
    <PhoneWidgetFrame title={title} testID="code-view-frame" inlineHeight={10_000} askText={askText}
      renderExpanded={() => <CodeLines lines={lines} total={lines.length} language={language} hits={hits} textStyle={textStyle} />}>
      {inline}
    </PhoneWidgetFrame>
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
  const wrap = useReadingPrefs((st) => st.wrapCode);
  const gutter = String(total).length;
  const tone: Record<TokenKind, string> = { plain: colors.text, keyword: colors.primary, string: colors.success, comment: colors.textMuted, number: colors.primary };
  const rows = lines.map((line, i) => (
    <Text key={i} selectable style={[textStyle, styles.line, hits.has(i + 1) && { backgroundColor: colors.surfaceHover }]} testID={hits.has(i + 1) ? 'code-view-hit' : undefined}>
      <Text style={{ color: colors.textMuted }}>{`${String(i + 1).padStart(gutter, ' ')}  `}</Text>
      {tokenizeLine(line, language).map((t, j) => <Text key={j} style={{ color: tone[t.kind] }}>{t.text}</Text>)}
    </Text>
  ));
  // Wrapped, a long line continues below itself; otherwise the block scrolls sideways.
  if (wrap) return <View testID="code-view-wrapped">{rows}</View>;
  return (
    <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
      <View>{rows}</View>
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

import React, { useMemo, useState } from 'react';
import { Alert, Clipboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { COLLAPSE_OVER, COLLAPSED_LINES, matchingLines, parseCodeInfo, tokenizeLine, type TokenKind } from './codeInfo';
import { saveCodeToArtifacts } from './saveCode';

/**
 * Code in a reply: a header with the file name and language, numbered and coloured lines, and Copy, Save, Find and Show all. A long
 * block starts folded. Save keeps it in Artifacts, where it can be edited, compared with earlier versions and exported.
 */
export function CodeBlockView({ code, info, textStyle }: { code: string; info?: string; textStyle?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { language, fileName } = useMemo(() => parseCodeInfo(info), [info]);
  const lines = useMemo(() => code.split('\n'), [code]);
  const long = lines.length > COLLAPSE_OVER;
  const [open, setOpen] = useState(!long);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const hits = useMemo(() => new Set(matchingLines(lines, query)), [lines, query]);
  const shown = open || finding ? lines : lines.slice(0, COLLAPSED_LINES);
  const gutter = String(lines.length).length;
  const tone: Record<TokenKind, string> = { plain: colors.text, keyword: colors.primary, string: colors.success, comment: colors.textMuted, number: colors.primary };
  const save = () => {
    try { saveCodeToArtifacts(code, fileName ?? `${language} code`, true); }
    catch (e) { Alert.alert('Cannot save code', (e as Error).message); }
  };
  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID="code-view">
      <View style={styles.header}>
        <Text style={[styles.meta, styles.flex, { color: colors.textMuted }]} numberOfLines={1} testID="code-view-title">
          {`${fileName ? `${fileName} · ` : ''}${language} · ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`}
        </Text>
        <Action label={copied ? 'Copied' : 'Copy code'} id="copy-code-copy-code" color={copied ? colors.primary : colors.textMuted} onPress={() => { Clipboard.setString(code); setCopied(true); }} />
        <Action label="Save" id="code-view-save" color={colors.textMuted} onPress={save} />
        <Action label={finding ? 'Close find' : 'Find'} id="code-view-find" color={colors.textMuted} onPress={() => { setFinding(!finding); setQuery(''); }} />
      </View>
      {finding && (
        <View style={styles.header}>
          <TextInput value={query} onChangeText={setQuery} placeholder="Find in code" placeholderTextColor={colors.textMuted} autoFocus
            style={[styles.find, styles.flex, { color: colors.text, borderColor: colors.border }]} testID="code-view-query" accessibilityLabel="Find in code" />
          <Text style={[styles.meta, { color: colors.textMuted }]} testID="code-view-hits">{query.trim() ? `${hits.size} ${hits.size === 1 ? 'line' : 'lines'}` : ''}</Text>
        </View>
      )}
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
        <View>
          {shown.map((line, i) => (
            <Text key={i} selectable style={[textStyle, styles.line, hits.has(i + 1) && { backgroundColor: colors.surfaceHover }]} testID={hits.has(i + 1) ? 'code-view-hit' : undefined}>
              <Text style={{ color: colors.textMuted }}>{`${String(i + 1).padStart(gutter, ' ')}  `}</Text>
              {tokenizeLine(line, language).map((t, j) => <Text key={j} style={{ color: tone[t.kind] }}>{t.text}</Text>)}
            </Text>
          ))}
        </View>
      </ScrollView>
      {long && !finding && (
        <Action label={open ? 'Show less' : `Show all ${lines.length} lines`} id="code-view-expand" color={colors.primary} onPress={() => setOpen(!open)} />
      )}
    </View>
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
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  meta: { ...TYPOGRAPHY.meta },
  flex: { flex: 1 },
  find: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  line: { fontFamily: 'monospace', marginVertical: 0 },
});

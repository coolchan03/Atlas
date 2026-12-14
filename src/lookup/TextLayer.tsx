/** Look up, Select text: the lines read from the picture drawn over it to tap, and the panel to copy or search them. */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { Rect } from './lookupBox';
import type { TextLine } from './lookupText';

export function LineHighlights({ lines, picked, area, onToggle }: { lines: TextLine[]; picked: number[]; area: Rect; onToggle: (index: number) => void }) {
  const { colors } = useTheme();
  return (
    <>
      {lines.map((line, i) => {
        const on = picked.includes(i);
        const place = { left: area.x + line.left * area.width, top: area.y + line.top * area.height, width: line.width * area.width, height: line.height * area.height };
        const tone = on ? { backgroundColor: `${colors.primary}55`, borderColor: colors.primary } : { borderColor: `${colors.primary}88` };
        return (
          <TouchableOpacity
            key={`${i}-${line.text}`}
            accessibilityRole="button"
            accessibilityLabel={line.text}
            accessibilityState={{ selected: on }}
            onPress={() => onToggle(i)}
            testID={`lookup-line-${i}`}
            style={[styles.line, place, tone]}
          />
        );
      })}
    </>
  );
}

export interface TextPanelProps {
  text: string;
  status: string | null;
  allPicked: boolean;
  onCopy: () => void;
  onSelectAll: () => void;
  onSearch: () => void;
}

export function TextPanel({ text, status, allPicked, onCopy, onSelectAll, onSearch }: TextPanelProps) {
  const { colors } = useTheme();
  const none = !text;
  return (
    <View style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="lookup-text-panel">
      {status ? <Text style={[styles.meta, { color: colors.textMuted }]} testID="lookup-text-status">{status}</Text> : null}
      <ScrollView style={styles.preview}>
        <Text selectable style={[styles.body, { color: none ? colors.textMuted : colors.text }]} testID="lookup-selected-text">
          {none ? 'Tap the lines you want, or press Select all.' : text}
        </Text>
      </ScrollView>
      <View style={styles.row}>
        <PanelButton label="Copy" id="lookup-copy" disabled={none} press={onCopy} />
        <PanelButton label={allPicked ? 'Clear' : 'Select all'} id="lookup-select-all" disabled={false} press={onSelectAll} />
        <PanelButton label="Search" id="lookup-search-text" disabled={none} press={onSearch} />
      </View>
    </View>
  );
}

function PanelButton({ label, id, disabled, press }: { label: string; id: string; disabled: boolean; press: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={press} testID={id} style={[styles.button, { borderColor: colors.border }, disabled && styles.dim]}>
      <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', borderWidth: 1, borderRadius: 4 },
  panel: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm, marginHorizontal: SPACING.md },
  preview: { maxHeight: 120 },
  row: { flexDirection: 'row', gap: SPACING.sm },
  button: { flex: 1, borderWidth: 1, borderRadius: 10, padding: SPACING.sm, alignItems: 'center' },
  dim: { opacity: 0.5 },
  body: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});

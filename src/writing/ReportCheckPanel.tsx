import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { finishReport, type FigureFlag } from './figureCheck';
import { parseReport } from './reportFigures';

const PLACEHOLDER = 'Revenue Q3 | 1250 | sales!B2, sales!B3\nsales!B2 = 800\nsales!B3 = 450';

const flagText = (label: string, f: FigureFlag): string => {
  if (f.reason === 'unlinked') return `${label}: no source cell is linked`;
  if (f.reason === 'missing-cell') return `${label}: a linked cell is not in the sources`;
  return `${label}: the sources give ${f.recomputed}, not the number shown`;
};

/** Report figures, each linked to its source cells. The report cannot be finished while any figure is flagged. */
export function ReportCheckPanel() {
  const { colors } = useTheme();
  const [input, setInput] = useState('');
  const [finished, setFinished] = useState(false);
  const parsed = parseReport(input);
  const { flags } = finishReport(parsed.figures, parsed.cells);
  const blocked = !parsed.figures.length || flags.length > 0 || parsed.errors.length > 0;
  const labelOf = (id: string) => parsed.figures.find((f) => f.id === id)?.label ?? id;

  const edit = (text: string) => { setInput(text); setFinished(false); };

  return (
    <View style={styles.section} testID="report-check">
      <TextInput
        value={input} onChangeText={edit} multiline placeholder={PLACEHOLDER} placeholderTextColor={colors.textMuted}
        accessibilityLabel="Report figures and source cells" testID="report-input"
        style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
      />
      {parsed.errors.map((e, i) => <Text key={`err-${i}`} style={[styles.note, { color: colors.error }]} testID={`report-error-${i}`}>{e}</Text>)}
      {flags.map((f) => <Text key={f.id} style={[styles.note, { color: colors.error }]} testID={`report-flag-${f.id}`}>{flagText(labelOf(f.id), f)}</Text>)}
      <Button title="Finish report" variant="outline" size="small" onPress={() => setFinished(true)} disabled={blocked} testID="report-finish" />
      {finished && !blocked && <Text style={[styles.note, { color: colors.text }]} testID="report-finished">Report finished. Every figure matches its sources.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  input: { minHeight: 96, borderWidth: 1, borderRadius: 8, padding: SPACING.md, textAlignVertical: 'top', ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
});

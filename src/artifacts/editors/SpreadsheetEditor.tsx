/**
 * Spreadsheet editor for CSV files: a grid with column letters and row numbers. Tap a cell to select it, tap it again (or use
 * the formula bar) to type in it; Enter moves down. Tap a column letter or row number to select it, or turn on "Select range"
 * to pick a block. Formulas (=SUM(B2:B9)) are worked out on the device by the app's own evaluator. The status line shows the
 * count, sum and average of the selection, like a desktop spreadsheet. Nothing here needs AI; "Ask" sends only the selected
 * cells.
 */
import React, { useMemo, useState } from 'react';
import { Clipboard, FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII } from '../../design/tokens';
import { EditorChrome, MONO, ToolButton } from './EditorChrome';
import { useEditorSelection, type EditorState } from '../editorSession';
import {
  cellName, columnName, computeSheet, deleteColumn, deleteRow, displayValue, inRange, insertColumn, insertRow, parseCsv,
  rangeName, rangeOf, rangeText, setCell, toCsv, type CellRange, type Rows,
} from '../sheet';
import type { WidgetViewProps } from '../../widgets/host/types';

type Pos = { row: number; col: number };

/** Count, sum and average of the numbers in a range (the status line). */
export function rangeStats(values: Array<Array<unknown>>, r: CellRange): { cells: number; numbers: number; sum: number } {
  let numbers = 0; let sum = 0;
  for (let row = r.top; row <= r.bottom; row += 1) for (let col = r.left; col <= r.right; col += 1) {
    const v = values[row]?.[col];
    if (typeof v === 'number') { numbers += 1; sum += v; }
  }
  return { cells: (r.bottom - r.top + 1) * (r.right - r.left + 1), numbers, sum };
}

export function SpreadsheetEditor(props: WidgetViewProps<EditorState>) {
  const { state, setState, compact, instanceId } = props;
  const { colors } = useTheme();
  const rows = useMemo(() => parseCsv(state.text), [state.text]);
  const computed = useMemo(() => computeSheet(rows), [rows]);
  const [anchor, setAnchor] = useState<Pos>({ row: 0, col: 0 });
  const [focus, setFocus] = useState<Pos>({ row: 0, col: 0 });
  const [extending, setExtending] = useState(false);
  const [editing, setEditing] = useState<Pos | null>(null);
  const range = rangeOf(anchor, focus);
  const height = Math.max(rows.length + (compact ? 1 : 5), compact ? 6 : 30);
  const width = Math.max((rows[0]?.length ?? 1) + (compact ? 0 : 2), compact ? 4 : 8);
  const colW = compact ? 76 : 104;
  const rowH = compact ? 32 : 40;
  const raw = rows[anchor.row]?.[anchor.col] ?? '';
  const error = computed.errors[`${anchor.row}:${anchor.col}`];
  const stats = rangeStats(computed.values, range);

  const edit = (fn: (r: Rows) => Rows) => setState((s) => ({ ...s, text: toCsv(fn(parseCsv(s.text))) }), { dirty: true });
  const setRaw = (p: Pos, value: string) => edit((r) => setCell(r, p, value));
  const publish = (r: CellRange) => useEditorSelection.getState().set({ instanceId, title: state.title, kind: 'sheet' }, `${rangeName(r)}\n${rangeText(rows, r)}`);
  const select = (p: Pos) => {
    if (extending) { setFocus(p); publish(rangeOf(anchor, p)); return; }
    if (anchor.row === p.row && anchor.col === p.col && focus.row === p.row && focus.col === p.col) { setEditing(p); return; }
    setEditing(null); setAnchor(p); setFocus(p); publish(rangeOf(p));
  };
  const selectBlock = (a: Pos, b: Pos) => { setEditing(null); setExtending(false); setAnchor(a); setFocus(b); publish(rangeOf(a, b)); };
  const lastRow = Math.max(rows.length - 1, 0);
  const lastCol = Math.max((rows[0]?.length ?? 1) - 1, 0);
  const clearRange = () => edit((r) => {
    let out = r;
    for (let row = range.top; row <= Math.min(range.bottom, out.length - 1); row += 1) for (let col = range.left; col <= range.right; col += 1) out = setCell(out, { row, col }, '');
    return out;
  });

  const tools = compact ? undefined : (
    <>
      <ToolButton text="Row above" label="Insert a row above" testID="sheet-row-above" onPress={() => edit((r) => insertRow(r, range.top))} />
      <ToolButton text="Row below" label="Insert a row below" testID="sheet-row-below" onPress={() => edit((r) => insertRow(r, range.bottom + 1))} />
      <ToolButton text="Column left" label="Insert a column to the left" testID="sheet-col-left" onPress={() => edit((r) => insertColumn(r, range.left))} />
      <ToolButton text="Column right" label="Insert a column to the right" testID="sheet-col-right" onPress={() => edit((r) => insertColumn(r, range.right + 1))} />
      <ToolButton text="Delete row" label="Delete the selected row" testID="sheet-row-delete" disabled={anchor.row > lastRow} onPress={() => edit((r) => deleteRow(r, anchor.row))} />
      <ToolButton text="Delete column" label="Delete the selected column" testID="sheet-col-delete" disabled={anchor.col > lastCol} onPress={() => edit((r) => deleteColumn(r, anchor.col))} />
      <ToolButton text="Clear" label="Clear the selected cells" testID="sheet-clear" onPress={clearRange} />
      <ToolButton icon="maximize" text="Select range" label="Select a range: tap the far corner next" testID="sheet-extend" active={extending} onPress={() => setExtending((v) => !v)} />
      <ToolButton icon="copy" label="Copy the selected cells" testID="sheet-copy" onPress={() => Clipboard.setString(rangeText(rows, range))} />
    </>
  );

  const cellBorder = { borderColor: colors.border };
  const renderRow = ({ index: row }: { index: number }) => (
    <View style={[styles.gridRow, { height: rowH }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Select row ${row + 1}`} onPress={() => selectBlock({ row, col: 0 }, { row, col: lastCol })}
        style={[styles.head, styles.rowHead, cellBorder, { backgroundColor: colors.surfaceLight }]}>
        <Text style={[styles.headText, { color: colors.textSecondary }]}>{row + 1}</Text>
      </TouchableOpacity>
      {Array.from({ length: width }, (_, col) => {
        const selected = inRange(range, row, col);
        const isAnchor = anchor.row === row && anchor.col === col;
        const isEditing = editing?.row === row && editing?.col === col;
        const err = computed.errors[`${row}:${col}`];
        const shown = err ? '#ERROR' : displayValue(computed.values[row]?.[col] ?? null);
        const numeric = typeof computed.values[row]?.[col] === 'number';
        return isEditing ? (
          <TextInput key={col} value={rows[row]?.[col] ?? ''} autoFocus onChangeText={(v) => setRaw({ row, col }, v)} testID={`sheet-input-${cellName(row, col)}`}
            accessibilityLabel={`Edit ${cellName(row, col)}`} autoCapitalize="none" autoCorrect={false} blurOnSubmit
            onSubmitEditing={() => { const next = { row: row + 1, col }; setEditing(null); setAnchor(next); setFocus(next); }} onBlur={() => setEditing(null)}
            style={[styles.cell, styles.cellInput, { width: colW, color: colors.text, borderColor: colors.borderFocus }]} />
        ) : (
          <TouchableOpacity key={col} testID={`sheet-cell-${cellName(row, col)}`} accessibilityRole="button"
            accessibilityLabel={`${cellName(row, col)}${shown ? `, ${shown}` : ', empty'}`} accessibilityState={{ selected }}
            onPress={() => select({ row, col })}
            style={[styles.cell, cellBorder, { width: colW, backgroundColor: selected ? colors.surfaceHover : undefined }, isAnchor && [styles.anchor, { borderColor: colors.primary }]]}>
            <Text numberOfLines={1} style={[styles.cellText, numeric && styles.number, { color: err ? colors.error : colors.text }]}>{shown}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  return (
    <EditorChrome {...props} kind="sheet" selection={`${rangeName(range)}\n${rangeText(rows, range)}`} tools={tools}>
      <View style={styles.formulaBar}>
        <Text style={[styles.cellRef, { color: colors.textSecondary, fontFamily: MONO }]} testID="sheet-ref">{rangeName(range)}</Text>
        <TextInput value={raw} onChangeText={(v) => setRaw(anchor, v)} placeholder="Value or =formula" placeholderTextColor={colors.textMuted}
          accessibilityLabel={`Contents of ${cellName(anchor.row, anchor.col)}`} testID="sheet-formula" autoCapitalize="none" autoCorrect={false}
          onSubmitEditing={() => { const next = { row: anchor.row + 1, col: anchor.col }; setAnchor(next); setFocus(next); }}
          style={[styles.formula, { color: colors.text, borderColor: colors.border, fontFamily: MONO }]} />
      </View>
      {!!error && <Text style={[styles.meta, { color: colors.error }]} testID="sheet-error" accessibilityLiveRegion="polite">{error}</Text>}
      <ScrollView horizontal keyboardShouldPersistTaps="handled" style={compact ? styles.gridCompact : styles.grid}>
        <View>
          <View style={[styles.gridRow, { height: rowH }]}>
            <View style={[styles.head, styles.rowHead, cellBorder, { backgroundColor: colors.surfaceLight }]} />
            {Array.from({ length: width }, (_, col) => (
              <TouchableOpacity key={col} accessibilityRole="button" accessibilityLabel={`Select column ${columnName(col)}`}
                onPress={() => selectBlock({ row: 0, col }, { row: lastRow, col })} testID={`sheet-col-${columnName(col)}`}
                style={[styles.head, cellBorder, { width: colW, backgroundColor: colors.surfaceLight }]}>
                <Text style={[styles.headText, { color: colors.textSecondary }]}>{columnName(col)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <FlatList data={Array.from({ length: height }, (_, i) => i)} keyExtractor={(i) => String(i)} renderItem={renderRow}
            keyboardShouldPersistTaps="handled" initialNumToRender={compact ? 6 : 30} windowSize={7} nestedScrollEnabled
            getItemLayout={(_, index) => ({ length: rowH, offset: rowH * index, index })} extraData={[state.text, anchor, focus, editing, width]}
            style={compact ? undefined : styles.rows} scrollEnabled={!compact} />
        </View>
      </ScrollView>
      {!compact && (
        <Text style={[styles.meta, { color: colors.textMuted }]} testID="sheet-status">
          {`${rangeName(range)} · ${stats.cells} ${stats.cells === 1 ? 'cell' : 'cells'}${stats.numbers ? ` · sum ${displayValue(stats.sum)} · average ${displayValue(stats.sum / stats.numbers)}` : ''}${extending ? ' · tap the far corner of the range' : ''}`}
        </Text>
      )}
    </EditorChrome>
  );
}

const styles = StyleSheet.create({
  formulaBar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  cellRef: { ...TYPOGRAPHY.bodySmall, minWidth: 64 },
  formula: { ...TYPOGRAPHY.bodySmall, flex: 1, borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  grid: { flexGrow: 0 },
  gridCompact: { flexGrow: 0 },
  rows: { maxHeight: 560 },
  gridRow: { flexDirection: 'row' },
  head: { justifyContent: 'center', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  rowHead: { width: 44 },
  headText: { ...TYPOGRAPHY.meta },
  cell: { borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', paddingHorizontal: 6 },
  cellInput: { borderWidth: 2, ...TYPOGRAPHY.bodySmall },
  cellText: { ...TYPOGRAPHY.bodySmall },
  number: { textAlign: 'right' },
  anchor: { borderWidth: 2 },
  meta: { ...TYPOGRAPHY.meta },
});

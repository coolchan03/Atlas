/**
 * Spreadsheet editor for CSV files: a grid with column letters and row numbers. Tap a cell to select it, tap it again (or use
 * the formula bar) to type in it; Enter moves down. Tap a column letter or row number to select it, or turn on "Select range"
 * to pick a block. Formulas (=SUM(B2:B9)) are worked out on the device by the app's own evaluator. The status line shows the
 * count, sum and average of the selection, like a desktop spreadsheet. With a keyboard: arrows, Tab, Enter, typing to edit and
 * Escape work as on a desktop spreadsheet (see sheetKeys.ts). A file bigger than the grid opens read only, with its full text
 * editable as text, so editing a cell can never drop the rows or columns past the grid. Nothing here needs AI; "Ask" sends only
 * the selected cells.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII } from '../../design/tokens';
import { EditorChrome, MONO, ToolButton } from './EditorChrome';
import { useEditorSelection, type EditorState } from '../editorSession';
import {
  cellName, columnName, computeSheet, deleteColumn, deleteRow, displayValue, insertColumn, insertRow, parseSheet,
  pasteTable, rangeName, rangeOf, rangeRows, rangeText, setCell, toCsv, SHEET_MAX_COLS, SHEET_MAX_ROWS, type CellRange, type ParsedSheet, type Rows,
} from '../sheet';
import { copyTableToClipboard, readClipboardTable } from '../../utils/richClipboard';
import { gridKeyAction, step, type GridKey } from '../sheetKeys';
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

type Editing = Pos & { original: string };
const DOWN = { dRow: 1, dCol: 0 };

/** Parses once per text: an edit made here hands over its new rows, so unchanged rows keep their identity and are not redrawn. */
function useSheet(text: string): [ParsedSheet, (next: { text: string; rows: Rows }) => void] {
  const cache = useRef<{ text: string; parsed: ParsedSheet } | null>(null);
  if (cache.current?.text !== text) cache.current = { text, parsed: parseSheet(text) };
  return [cache.current.parsed, (next) => { cache.current = { text: next.text, parsed: { rows: next.rows } }; }];
}

interface RowProps {
  row: number; width: number; colW: number; rowH: number;
  shown: string[]; kinds: string;
  selLeft: number; selRight: number; anchorCol: number; editingCol: number; editValue: string;
  readOnly: boolean;
  on: React.MutableRefObject<RowHandlers>;
}
interface RowHandlers {
  select: (p: Pos) => void; selectRow: (row: number) => void; change: (p: Pos, v: string) => void;
  submit: (p: Pos) => void; blur: () => void;
}
const same = (a: string[], b: string[]) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));
const rowEqual = (a: RowProps, b: RowProps) => a.row === b.row && a.width === b.width && a.colW === b.colW && a.rowH === b.rowH && a.kinds === b.kinds
  && a.selLeft === b.selLeft && a.selRight === b.selRight && a.anchorCol === b.anchorCol && a.editingCol === b.editingCol
  && a.editValue === b.editValue && a.readOnly === b.readOnly && same(a.shown, b.shown);

const GridRow = memo(function RowView(p: RowProps) {
  const { colors } = useTheme();
  const cellBorder = { borderColor: colors.border };
  return (
    <View style={[styles.gridRow, { height: p.rowH }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Select row ${p.row + 1}`} onPress={() => p.on.current.selectRow(p.row)}
        style={[styles.head, styles.rowHead, cellBorder, { backgroundColor: colors.surfaceLight }]}>
        <Text style={[styles.headText, { color: colors.textSecondary }]}>{p.row + 1}</Text>
      </TouchableOpacity>
      {Array.from({ length: p.width }, (_, col) => {
        const name = cellName(p.row, col);
        if (col === p.editingCol) {
          return (
            <TextInput key={col} value={p.editValue} autoFocus onChangeText={(v) => p.on.current.change({ row: p.row, col }, v)} testID={`sheet-input-${name}`}
              accessibilityLabel={`Edit ${name}`} autoCapitalize="none" autoCorrect={false} blurOnSubmit
              onSubmitEditing={() => p.on.current.submit({ row: p.row, col })} onBlur={() => p.on.current.blur()}
              style={[styles.cell, styles.cellInput, { width: p.colW, color: colors.text, borderColor: colors.borderFocus }]} />
          );
        }
        const selected = col >= p.selLeft && col <= p.selRight;
        const shown = p.shown[col] ?? '';
        const kind = p.kinds[col];
        return (
          <TouchableOpacity key={col} testID={`sheet-cell-${name}`} accessibilityRole="button"
            accessibilityLabel={`${name}${shown ? `, ${shown}` : ', empty'}`} accessibilityState={{ selected }}
            onPress={() => p.on.current.select({ row: p.row, col })}
            style={[styles.cell, cellBorder, { width: p.colW, backgroundColor: selected ? colors.surfaceHover : undefined }, col === p.anchorCol && [styles.anchor, { borderColor: colors.primary }]]}>
            <Text numberOfLines={1} style={[styles.cellText, kind === 'n' && styles.number, { color: kind === 'e' ? colors.error : colors.text }]}>{shown}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}, rowEqual);

/** The keyboard: a key listener on desktop hosts that have one (web, desktop wrappers), the grid's own key events on Windows. */
function useGridKeys(active: boolean, onKey: (k: GridKey) => boolean): object {
  const handler = useRef(onKey);
  handler.current = onKey;
  useEffect(() => {
    const target = globalThis as unknown as {
      addEventListener?: (type: 'keydown', l: (e: KeyboardLike) => void) => void;
      removeEventListener?: (type: 'keydown', l: (e: KeyboardLike) => void) => void;
    };
    if (!active || Platform.OS === 'windows' || typeof target.addEventListener !== 'function') return undefined;
    const listener = (e: KeyboardLike) => { if (handler.current(toKey(e))) e.preventDefault?.(); };
    target.addEventListener('keydown', listener);
    return () => target.removeEventListener?.('keydown', listener);
  }, [active]);
  return Platform.OS === 'windows'
    ? { focusable: true, onKeyDown: (e: { nativeEvent: KeyboardLike; preventDefault?: () => void }) => { if (handler.current(toKey(e.nativeEvent))) e.preventDefault?.(); } }
    : {};
}
type KeyboardLike = { key: string; shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; preventDefault?: () => void };
const toKey = (e: KeyboardLike): GridKey => ({ key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });

/** Only the grid used last listens to the keyboard, so two open sheets never both move. */
let keyOwner = 0;
let ownerSeq = 0;

export function SpreadsheetEditor(props: WidgetViewProps<EditorState>) {
  const { state, setState, compact, instanceId } = props;
  const { colors } = useTheme();
  const [sheet, adopt] = useSheet(state.text);
  const rows = sheet.rows;
  const readOnly = !!sheet.tooBig;
  const computed = useMemo(() => computeSheet(rows), [rows]);
  const [anchor, setAnchor] = useState<Pos>({ row: 0, col: 0 });
  const [focus, setFocus] = useState<Pos>({ row: 0, col: 0 });
  const [extending, setExtending] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [asText, setAsText] = useState(false);
  const [owner] = useState(() => ++ownerSeq);
  const [active, setActive] = useState(false);
  const list = useRef<FlatList<number>>(null);
  const range = rangeOf(anchor, focus);
  const { height, width, colW, rowH } = gridSize(rows, !!compact, readOnly);
  const raw = rows[anchor.row]?.[anchor.col] ?? '';
  const error = computed.errors[`${anchor.row}:${anchor.col}`];
  const stats = rangeStats(computed.values, range);
  const display = useMemo(() => computed.values.map((r, ri) => ({
    shown: r.map((v, ci) => (computed.errors[`${ri}:${ci}`] ? '#ERROR' : displayValue(v))),
    kinds: r.map((v, ci) => (computed.errors[`${ri}:${ci}`] ? 'e' : typeof v === 'number' ? 'n' : '-')).join(''),
  })), [computed]);

  const edit = (fn: (r: Rows) => Rows) => {
    if (readOnly) return;
    const next = fn(rows);
    if (next === rows) return;
    const text = toCsv(next);
    adopt({ text, rows: next });
    setState((s) => ({ ...s, text }), { dirty: true });
  };
  const setRaw = (p: Pos, value: string) => edit((r) => setCell(r, p, value));
  const publish = (r: CellRange) => useEditorSelection.getState().set({ instanceId, title: state.title, kind: 'sheet' }, `${rangeName(r)}\n${rangeText(rows, r)}`);
  const take = () => { keyOwner = owner; setActive(true); };
  const moveTo = (p: Pos, extend = false) => {
    if (extend) { setFocus(p); publish(rangeOf(anchor, p)); } else { setAnchor(p); setFocus(p); publish(rangeOf(p)); }
    list.current?.scrollToIndex?.({ index: Math.min(p.row, height - 1), viewPosition: 0.5, animated: false });
  };
  const startEdit = (p: Pos, text?: string) => {
    if (readOnly) return;
    setEditing({ ...p, original: rows[p.row]?.[p.col] ?? '' });
    if (text !== undefined) setRaw(p, text);
  };
  const select = (p: Pos) => {
    take();
    if (extending) { setFocus(p); publish(rangeOf(anchor, p)); return; }
    if (anchor.row === p.row && anchor.col === p.col && focus.row === p.row && focus.col === p.col) { startEdit(p); return; }
    setEditing(null); setAnchor(p); setFocus(p); publish(rangeOf(p));
  };
  const selectBlock = (a: Pos, b: Pos) => { take(); setEditing(null); setExtending(false); setAnchor(a); setFocus(b); publish(rangeOf(a, b)); };
  const lastRow = Math.max(rows.length - 1, 0);
  const lastCol = Math.max((rows[0]?.length ?? 1) - 1, 0);
  const clearRange = () => edit((r) => {
    let out = r;
    for (let row = range.top; row <= Math.min(range.bottom, out.length - 1); row += 1) for (let col = range.left; col <= range.right; col += 1) out = setCell(out, { row, col }, '');
    return out;
  });
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const copySelection = (plain: 'tsv' | 'csv' = 'tsv') => copyTableToClipboard(rangeRows(rowsRef.current, range), plain);
  const pasteFromClipboard = async () => {
    if (readOnly) return;
    let pasted: Rows;
    try { pasted = await readClipboardTable(); } catch { return; }
    if (!pasted.length) return;
    const at = { row: anchor.row, col: anchor.col };
    const current = rowsRef.current;
    const next = pasteTable(current, at, pasted);
    if (next === current) return;
    const text = toCsv(next);
    const pastedWidth = Math.max(1, ...pasted.map((r) => r.length));
    rowsRef.current = next;
    adopt({ text, rows: next });
    setState((s) => ({ ...s, text }), { dirty: true });
    setEditing(null);
    setExtending(false);
    setAnchor(at);
    setFocus({ row: Math.min(at.row + pasted.length - 1, SHEET_MAX_ROWS - 1), col: Math.min(at.col + pastedWidth - 1, SHEET_MAX_COLS - 1) });
  };
  const size = { rows: height, cols: width };
  // eslint-disable-next-line complexity -- keyboard handling groups clipboard, navigation and edit keys in one handler
  const onKey = (k: GridKey): boolean => {
    if (keyOwner !== owner || asText) return false;
    if (!editing && (TextInput.State?.currentlyFocusedInput?.() ?? null)) return false;
    if (!editing && (k.ctrl || k.meta) && !k.alt) {
      const key = k.key.toLowerCase();
      if (key === 'c') { void copySelection(k.shift ? 'csv' : 'tsv'); return true; }
      if (key === 'v') { void pasteFromClipboard(); return true; }
    }
    const a = gridKeyAction(k, !!editing);
    if (!a) return false;
    switch (a.type) {
      case 'move': moveTo(step(a.extend ? focus : anchor, a, size), a.extend); break;
      case 'edit': startEdit(anchor, a.text); break;
      case 'clear': clearRange(); break;
      case 'collapse': setFocus(anchor); publish(rangeOf(anchor)); break;
      case 'commit': setEditing(null); moveTo(step(editing!, a, size)); break;
      case 'cancel': setRaw(editing!, editing!.original); setEditing(null); break;
    }
    return true;
  };
  const keyProps = useGridKeys(active && !compact, onKey);
  const handlers = useRef<RowHandlers>(null as unknown as RowHandlers);
  handlers.current = {
    select, selectRow: (row) => selectBlock({ row, col: 0 }, { row, col: lastCol }), change: setRaw,
    submit: (p) => { setEditing(null); moveTo(step(p, DOWN, size)); }, blur: () => setEditing(null),
  };

  const tools = compact ? undefined : (
    <SheetTools readOnly={readOnly} asText={asText} extending={extending} canDeleteRow={anchor.row <= lastRow} canDeleteCol={anchor.col <= lastCol}
      on={{
        rowAbove: () => edit((r) => insertRow(r, range.top)), rowBelow: () => edit((r) => insertRow(r, range.bottom + 1)),
        colLeft: () => edit((r) => insertColumn(r, range.left)), colRight: () => edit((r) => insertColumn(r, range.right + 1)),
        deleteRow: () => edit((r) => deleteRow(r, anchor.row)), deleteCol: () => edit((r) => deleteColumn(r, anchor.col)),
        clear: clearRange, extend: () => setExtending((v) => !v), copy: () => { void copySelection('tsv'); },
        copyCsv: () => { void copySelection('csv'); }, paste: () => { void pasteFromClipboard(); },
        text: () => { setEditing(null); setAsText((v) => !v); },
      }} />
  );
  const banner = sheet.tooBig ? <TooBig size={sheet.tooBig} /> : null;

  if (asText && !compact) {
    return (
      <EditorChrome {...props} kind="sheet" selection="" tools={tools}>
        {banner}
        <TextInput value={state.text} onChangeText={(text) => setState((s) => ({ ...s, text }), { dirty: true })} multiline scrollEnabled textAlignVertical="top"
          autoCapitalize="none" autoCorrect={false} accessibilityLabel="File text" testID="sheet-text"
          style={[styles.textMode, { color: colors.text, borderColor: colors.border, fontFamily: MONO }]} />
      </EditorChrome>
    );
  }

  const cellBorder = { borderColor: colors.border };
  const renderRow = ({ index: row }: { index: number }) => (
    <GridRow {...rowProps({ row, range, anchor, editing, rows, display })} width={width} colW={colW} rowH={rowH} readOnly={readOnly} on={handlers} />
  );

  return (
    <EditorChrome {...props} kind="sheet" selection={`${rangeName(range)}\n${rangeText(rows, range)}`} tools={tools}>
      {banner}
      <View style={styles.formulaBar}>
        <Text style={[styles.cellRef, { color: colors.textSecondary, fontFamily: MONO }]} testID="sheet-ref">{rangeName(range)}</Text>
        <TextInput value={raw} onChangeText={(v) => setRaw(anchor, v)} placeholder={readOnly ? 'Read only' : 'Value or =formula'} placeholderTextColor={colors.textMuted}
          accessibilityLabel={`Contents of ${cellName(anchor.row, anchor.col)}`} testID="sheet-formula" autoCapitalize="none" autoCorrect={false} editable={!readOnly}
          onFocus={() => setActive(false)} onBlur={() => setActive(true)}
          onSubmitEditing={() => moveTo(step(anchor, DOWN, size))}
          style={[styles.formula, { color: colors.text, borderColor: colors.border, fontFamily: MONO }]} />
      </View>
      {!!error && <Text style={[styles.meta, { color: colors.error }]} testID="sheet-error" accessibilityLiveRegion="polite">{error}</Text>}
      <View {...keyProps} style={compact ? undefined : styles.gridWrap} accessibilityLabel="Cells" testID="sheet-grid">
        <ScrollView horizontal keyboardShouldPersistTaps="handled" style={compact ? styles.gridCompact : styles.grid} contentContainerStyle={compact ? undefined : styles.gridContent}>
          <View style={compact ? undefined : styles.gridPane}>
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
            <FlatList ref={list} data={Array.from({ length: height }, (_, i) => i)} keyExtractor={(i) => String(i)} renderItem={renderRow}
              keyboardShouldPersistTaps="handled" initialNumToRender={compact ? 6 : 20} maxToRenderPerBatch={10} windowSize={5} nestedScrollEnabled
              removeClippedSubviews={Platform.OS === 'android'}
              getItemLayout={(_, index) => ({ length: rowH, offset: rowH * index, index })} extraData={[display, anchor, focus, editing, width]}
              style={compact ? undefined : styles.rows} scrollEnabled={!compact} />
          </View>
        </ScrollView>
      </View>
      {!compact && <StatusLine range={range} stats={stats} extending={extending} />}
    </EditorChrome>
  );
}


/** How many rows and columns the grid shows (a few empty ones past the data to type into), and the cell size. */
function gridSize(rows: Rows, compact: boolean, readOnly: boolean) {
  const spare = compact || readOnly;
  return {
    height: Math.max(rows.length + (spare ? 1 : 5), compact ? 6 : 30),
    width: Math.max((rows[0]?.length ?? 1) + (spare ? 0 : 2), compact ? 4 : 8),
    colW: compact ? 76 : 104,
    rowH: compact ? 32 : 40,
  };
}

/** The per-row props that change with the selection and the data. */
function rowProps({ row, range, anchor, editing, rows, display }: {
  row: number; range: CellRange; anchor: Pos; editing: Editing | null; rows: Rows; display: Array<{ shown: string[]; kinds: string }>;
}): Pick<RowProps, 'row' | 'shown' | 'kinds' | 'selLeft' | 'selRight' | 'anchorCol' | 'editingCol' | 'editValue'> {
  const inSel = row >= range.top && row <= range.bottom;
  const editsHere = editing?.row === row;
  return {
    row, shown: display[row]?.shown ?? [], kinds: display[row]?.kinds ?? '',
    selLeft: inSel ? range.left : -1, selRight: inSel ? range.right : -2, anchorCol: anchor.row === row ? anchor.col : -1,
    editingCol: editsHere ? editing!.col : -1, editValue: editsHere ? rows[row]?.[editing!.col] ?? '' : '',
  };
}

interface ToolHandlers {
  rowAbove: () => void; rowBelow: () => void; colLeft: () => void; colRight: () => void; deleteRow: () => void; deleteCol: () => void;
  clear: () => void; extend: () => void; copy: () => void; copyCsv: () => void; paste: () => void; text: () => void;
}
function SheetTools({ readOnly, asText, extending, canDeleteRow, canDeleteCol, on }: {
  readOnly: boolean; asText: boolean; extending: boolean; canDeleteRow: boolean; canDeleteCol: boolean; on: ToolHandlers;
}) {
  return (
    <>
      {!readOnly && !asText && (
        <>
          <ToolButton text="Row above" label="Insert a row above" testID="sheet-row-above" onPress={on.rowAbove} />
          <ToolButton text="Row below" label="Insert a row below" testID="sheet-row-below" onPress={on.rowBelow} />
          <ToolButton text="Column left" label="Insert a column to the left" testID="sheet-col-left" onPress={on.colLeft} />
          <ToolButton text="Column right" label="Insert a column to the right" testID="sheet-col-right" onPress={on.colRight} />
          <ToolButton text="Delete row" label="Delete the selected row" testID="sheet-row-delete" disabled={!canDeleteRow} onPress={on.deleteRow} />
          <ToolButton text="Delete column" label="Delete the selected column" testID="sheet-col-delete" disabled={!canDeleteCol} onPress={on.deleteCol} />
          <ToolButton text="Clear" label="Clear the selected cells" testID="sheet-clear" onPress={on.clear} />
        </>
      )}
      {!asText && <ToolButton icon="maximize" text="Select range" label="Select a range: tap the far corner next" testID="sheet-extend" active={extending} onPress={on.extend} />}
      {!asText && <ToolButton icon="copy" text="Copy" label="Copy the selected cells as a table (HTML and TSV)" testID="sheet-copy" onPress={on.copy} />}
      {!asText && <ToolButton icon="file-text" text="CSV" label="Copy the selected cells as CSV" testID="sheet-copy-csv" onPress={on.copyCsv} />}
      {!asText && <ToolButton icon="clipboard" text="Paste" label="Paste a table from the clipboard" testID="sheet-paste" disabled={readOnly} onPress={on.paste} />}
      <ToolButton icon="file-text" text={asText ? 'Grid' : 'Text'} label={asText ? 'Show the grid' : 'Edit the file as text'} testID="sheet-as-text" active={asText} onPress={on.text} />
    </>
  );
}

function TooBig({ size }: { size: { rows: number; cols: number } }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.meta, { color: colors.warning }]} testID="sheet-too-big" accessibilityLiveRegion="polite">
      {`This file has ${size.rows} rows and ${size.cols} columns. The grid edits up to ${SHEET_MAX_ROWS} rows and ${SHEET_MAX_COLS} columns, so it shows the first part read only and keeps the rest safe. Use Text to edit the whole file.`}
    </Text>
  );
}

function StatusLine({ range, stats, extending }: { range: CellRange; stats: { cells: number; numbers: number; sum: number }; extending: boolean }) {
  const { colors } = useTheme();
  const numbers = stats.numbers ? ` · sum ${displayValue(stats.sum)} · average ${displayValue(stats.sum / stats.numbers)}` : '';
  return (
    <Text style={[styles.meta, { color: colors.textMuted }]} testID="sheet-status">
      {`${rangeName(range)} · ${stats.cells} ${stats.cells === 1 ? 'cell' : 'cells'}${numbers}${extending ? ' · tap the far corner of the range' : ''}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  formulaBar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexShrink: 0 },
  cellRef: { ...TYPOGRAPHY.bodySmall, minWidth: 64 },
  formula: { ...TYPOGRAPHY.bodySmall, flex: 1, borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, paddingVertical: 4 },
  gridWrap: { flex: 1, minHeight: 0 },
  grid: { flex: 1, minHeight: 0 },
  gridContent: { flexGrow: 1 },
  gridPane: { flex: 1, minHeight: 0 },
  gridCompact: { flexGrow: 0 },
  rows: { flex: 1, minHeight: 0 },
  gridRow: { flexDirection: 'row' },
  head: { justifyContent: 'center', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  rowHead: { width: 44 },
  headText: { ...TYPOGRAPHY.meta },
  cell: { borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', paddingHorizontal: 6 },
  cellInput: { borderWidth: 2, ...TYPOGRAPHY.bodySmall },
  cellText: { ...TYPOGRAPHY.bodySmall },
  number: { textAlign: 'right' },
  anchor: { borderWidth: 2 },
  meta: { ...TYPOGRAPHY.meta, flexShrink: 0 },
  textMode: { ...TYPOGRAPHY.bodySmall, flex: 1, minHeight: 120, borderWidth: 1, borderRadius: RADII.sm, padding: SPACING.sm },
});

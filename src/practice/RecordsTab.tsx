/** Client work, meetings, decisions, admin, vendors, experiments and templates, in one place. */
import React, { useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { usePractice } from './practiceStore';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { useBusinessDrafts } from './draftStore';
import { PERIODS, RECORD_KINDS, RECORD_SORTS, addMonths, clientCopy, completeRecords, emptyDraft, expenseTotals, findRecords, finishedStatus, inPeriod, isOpen, isOverdue, isStale, kindDef, postponeRecords, putBack, recordsCsv, saveRecord, sortRecords, type BusinessRecord, type Period, type RecordChange, type RecordDraft, type RecordKind, type RecordSort } from './register';
import { saveText } from '../study/exportFiles';
import { addLaunchPlan, addStarterTemplates } from './starters';
import { dayText } from './clients';
import { RecordsImport } from './RecordsImport';

type Styles = ReturnType<typeof createStyles>;

/** One-tap dates for the date box. */
const quickDays = (now = Date.now()): Array<[string, string]> => {
  const today = dayText(now);
  return [['Today', today], ['In a week', dayText(now + 7 * 86_400_000)], ['In a month', addMonths(today, 1)]];
};

const Form: React.FC<{ draft: RecordDraft; styles: Styles; muted: string; onChange: (d: RecordDraft) => void; onSave: () => void; onClear: () => void }> = ({ draft, styles, muted, onChange, onSave, onClear }) => {
  const def = kindDef(draft.kind);
  const input = (f: { id: string; label: string; value: string; multi?: boolean; set: (v: string) => void }) => (
    <TextInput key={f.id} value={f.value} onChangeText={f.set} placeholder={f.label} placeholderTextColor={muted} accessibilityLabel={f.label}
      multiline={f.multi} style={[styles.input, f.multi && styles.multi]} testID={`record-field-${f.id}`} />
  );
  return (
    <View style={styles.card} testID="record-form">
      <Text style={styles.name}>{draft.id ? `Edit ${def.one}` : `New ${def.one}`}</Text>
      {input({ id: 'title', label: def.titleLabel, value: draft.title, set: (title) => onChange({ ...draft, title }) })}
      {input({ id: 'due', label: `${def.dueLabel} (YYYY-MM-DD, optional)`, value: draft.due, set: (due) => onChange({ ...draft, due }) })}
      <View style={styles.row}>
        {quickDays().map(([label, day]) => <Button key={label} title={label} size="small" variant="ghost" onPress={() => onChange({ ...draft, due: day })} testID={`record-due-${label}`} />)}
      </View>
      <View style={styles.row}>
        {def.statuses.map((s) => (
          <TouchableOpacity key={s} onPress={() => onChange({ ...draft, status: s })} accessibilityRole="radio" accessibilityState={{ selected: draft.status === s }} style={[styles.chip, draft.status === s && styles.chipOn]} testID={`record-status-${s}`}>
            <Text style={draft.status === s ? styles.chipTextOn : styles.chipText}>{s}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {def.fields.map((f) => input({ id: f.key, label: f.label, multi: f.multi, value: draft.fields[f.key] ?? '', set: (v) => onChange({ ...draft, fields: { ...draft.fields, [f.key]: v } }) }))}
      <View style={styles.row}>
        <Button title="Save" size="small" onPress={onSave} testID="record-save" />
        <Button title="Clear" size="small" variant="ghost" onPress={onClear} testID="record-clear" />
      </View>
    </View>
  );
};

const countLabel = (label: string, open: number) => (open ? `${label} (${open})` : label);

const Choices = <T extends string>({ items, on, pick, prefix, styles }: { items: Array<{ id: T; label: string }>; on: T; pick: (id: T) => void; prefix: string; styles: Styles }) => (
  <View style={styles.row}>
    {items.map((i) => (
      <TouchableOpacity key={i.id} onPress={() => pick(i.id)} accessibilityRole="radio" accessibilityState={{ selected: on === i.id }} style={[styles.chip, on === i.id && styles.chipOn]} testID={`${prefix}-${i.id}`}>
        <Text style={on === i.id ? styles.chipTextOn : styles.chipText}>{i.label}</Text>
      </TouchableOpacity>
    ))}
  </View>
);

const totalsLine = (records: BusinessRecord[]): string => {
  const { total, byCategory, unreadable } = expenseTotals(records);
  return `Total ${total.toFixed(2)}${byCategory.length ? `: ${byCategory.map(([c, n]) => `${c} ${n.toFixed(2)}`).join(', ')}` : ''}${unreadable ? `. ${unreadable} without a readable amount` : ''}`;
};

export const RecordsTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  // Room for two panes: the form stays in view while the list is worked through.
  const wide = useLayoutClass().layoutClass !== 'compact';
  const records = usePractice((s) => s.getWorkspace(projectId).records);
  const [kind, setKind] = useState<RecordKind>('deliverable');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // The list just before and just after one bulk change, so Undo takes back that change and nothing else.
  const [undo, setUndo] = useState<RecordChange | null>(null);
  const [note, setNote] = useState('');
  const key = `${projectId ?? 'device'}:${kind}`;
  const draft = useBusinessDrafts((s) => s.drafts[key]) ?? emptyDraft(kind);
  const setDraft = (d: RecordDraft | null) => useBusinessDrafts.getState().setDraft(key, d);
  const all = records ?? [];
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [sort, setSort] = useState<RecordSort>('due');
  const [period, setPeriod] = useState<Period>('all');
  const today = dayText(Date.now());
  // The period applies to expenses, where a month's or a year's total is what is wanted.
  const inScope = kind === 'expense' ? inPeriod(all.filter((r) => r.kind === kind), period, today) : all.filter((r) => r.kind === kind);
  const shown = sortRecords(findRecords(inScope, query, openOnly), sort);
  const saveCsv = () => {
    saveText(`${kind}-${today}.csv`, recordsCsv(kind, inScope))
      .then((where) => setNote(where ? `Saved to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setNote(`Could not save the file: ${e.message}`));
  };
  const write = (next: BusinessRecord[]) => usePractice.getState().setRecords(next, projectId);

  const save = () => {
    try { write(saveRecord(all, draft)); setDraft(null); setNote('Saved.'); } catch (e) { setNote((e as Error).message); }
  };
  // Only what is on screen: a selected record hidden by the search or a filter is left alone.
  const picked = new Set(shown.filter((r) => selected.has(r.id)).map((r) => r.id));
  const change = (after: BusinessRecord[], said: string) => {
    setUndo({ before: all, after });
    write(after);
    setNote(said);
    setSelected(new Set());
  };
  const finish = () => change(completeRecords(all, picked), `Marked ${picked.size} done.`);
  const remove = () => change(all.filter((r) => !picked.has(r.id)), `Deleted ${picked.size}.`);
  const postpone = () => change(postponeRecords(all, picked, today), `Moved ${picked.size} a week on.`);
  const takeBack = () => { if (undo) write(putBack(all, undo)); setUndo(null); setNote('Put back.'); };
  const toggle = (id: string) => setSelected((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; });
  const copy = (text: string, said: string) => { Clipboard.setString(text); setNote(said); };

  return (
    <View style={styles.box} testID="records-tab">
      <View style={styles.row}>
        {RECORD_KINDS.map((k) => (
          <TouchableOpacity key={k.id} onPress={() => { setKind(k.id); setSelected(new Set()); setNote(''); }} accessibilityRole="tab" accessibilityState={{ selected: kind === k.id }} style={[styles.chip, kind === k.id && styles.chipOn]} testID={`record-kind-${k.id}`}>
            <Text style={kind === k.id ? styles.chipTextOn : styles.chipText}>{countLabel(k.label, all.filter((r) => r.kind === k.id && isOpen(r)).length)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={wide ? styles.split : styles.box}>
      <View style={wide ? styles.pane : undefined}>
        <Form draft={draft} styles={styles} muted={colors.textMuted} onChange={setDraft} onSave={save} onClear={() => setDraft(null)} />
      </View>
      <View style={[styles.box, wide && styles.pane]}>
      {note ? <Text style={styles.meta} testID="record-note">{note}</Text> : null}
      {undo ? <Button title="Undo" size="small" variant="outline" onPress={takeBack} testID="record-undo" /> : null}
      {picked.size ? (
        <View style={styles.row}>
          {finishedStatus(kind) ? <Button title={`Mark ${picked.size} done`} size="small" onPress={finish} testID="record-bulk-done" /> : null}
          <Button title="Push back a week" size="small" variant="ghost" onPress={postpone} testID="record-bulk-later" />
          <Button title="Delete selected" size="small" variant="outline" onPress={remove} testID="record-bulk-delete" />
        </View>
      ) : null}
      <TextInput value={query} onChangeText={setQuery} placeholder="Search these records" placeholderTextColor={colors.textMuted} accessibilityLabel="Search records" style={styles.input} testID="record-search" />
      <View style={styles.row}>
        <Button title={openOnly ? 'Show finished too' : 'Hide finished'} size="small" variant="ghost" onPress={() => setOpenOnly((v) => !v)} testID="record-open-only" />
        {kind === 'template' ? <Button title="Add starter templates" size="small" variant="outline" onPress={() => { write(addStarterTemplates(all)); setNote('Starter templates added as drafts. Edit the parts in [brackets].'); }} testID="record-starters" /> : null}
        {kind === 'admin' ? <Button title="Add a start-a-business plan" size="small" variant="outline" onPress={() => { write(addLaunchPlan(all, dayText(Date.now()))); setNote('Ten start-up steps added, one a week. Move the dates to suit you.'); }} testID="record-launch" /> : null}
      </View>
      <RecordsImport key={kind} kind={kind} list={all} onAdd={(result, said) => (result.added ? change(result.records, said) : setNote(said))} />
      <Choices items={RECORD_SORTS} on={sort} pick={setSort} prefix="record-sort" styles={styles} />
      {kind === 'expense' ? <Choices items={PERIODS} on={period} pick={(p) => { setPeriod(p); setSelected(new Set()); }} prefix="record-period" styles={styles} /> : null}
      {kind === 'expense' && shown.length ? <Text style={styles.name} testID="record-totals">{totalsLine(shown)}</Text> : null}
      {shown.length ? (
        <View style={styles.row}>
          <Button title="Copy list as CSV" size="small" variant="ghost" onPress={() => copy(recordsCsv(kind, inScope), 'CSV copied. Paste it into a spreadsheet.')} testID="record-csv" />
          <Button title="Save as a spreadsheet file" size="small" variant="ghost" onPress={saveCsv} testID="record-csv-file" />
        </View>
      ) : <Text style={styles.meta}>Nothing here yet.</Text>}
      {shown.map((r) => (
        <View key={r.id} style={styles.card} testID={`record-${r.id}`}>
          <View style={styles.row}>
            <TouchableOpacity onPress={() => toggle(r.id)} accessibilityRole="checkbox" accessibilityState={{ checked: selected.has(r.id) }} accessibilityLabel={`Select ${r.title}`} hitSlop={8} testID={`record-select-${r.id}`}>
              <Icon name={selected.has(r.id) ? 'check-square' : 'square'} size={18} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.grow} onPress={() => setDraft({ id: r.id, kind: r.kind, title: r.title, status: r.status, due: r.due, fields: { ...r.fields } })} accessibilityRole="button" accessibilityLabel={`Edit ${r.title}`} testID={`record-edit-${r.id}`}>
              <Text style={styles.name}>{r.title}</Text>
              <Text style={isOverdue(r, today) ? styles.stale : styles.meta}>{[isOverdue(r, today) ? 'Overdue' : '', r.status, r.due, r.fields.client].filter(Boolean).join(', ')}</Text>
              {isStale(r) ? <Text style={styles.stale}>Not updated for over 90 days. Check it is still right.</Text> : null}
            </TouchableOpacity>
          </View>
          <View style={styles.row}>
            {r.kind === 'deliverable' || r.kind === 'meeting' ? <Button title="Copy client version" size="small" variant="ghost" onPress={() => copy(clientCopy(r), 'Client version copied. Internal notes are left out.')} testID={`record-client-copy-${r.id}`} /> : null}
            {r.kind === 'template' && r.fields.body ? <Button title="Copy text" size="small" variant="ghost" onPress={() => copy(r.fields.body, r.status === 'Approved' ? 'Approved text copied.' : 'Copied. This template is still a draft.')} /> : null}
            <Button title="Duplicate" size="small" variant="ghost" onPress={() => { setDraft({ kind: r.kind, title: `${r.title} (copy)`, status: kindDef(r.kind).statuses[0], due: '', fields: { ...r.fields } }); setNote('Copied into the form. Change what differs, then Save.'); }} testID={`record-duplicate-${r.id}`} />
            {r.versions?.length ? <Button title={`Restore previous (${r.versions.length})`} size="small" variant="ghost" onPress={() => { const [last] = r.versions!; write(saveRecord(all, { id: r.id, kind: r.kind, title: last.title, status: 'Draft', due: r.due, fields: last.fields })); setNote('Previous text restored as a draft.'); }} testID={`record-restore-${r.id}`} /> : null}
          </View>
        </View>
      ))}
      </View>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: SPACING.xs },
  grow: { flex: 1 },
  split: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.md },
  pane: { flex: 1 },
  card: { padding: SPACING.md, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 72, textAlignVertical: 'top' as const },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  stale: { ...TYPOGRAPHY.meta, color: colors.error },
});

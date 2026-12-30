/** Above the client list: search, stage and order, paste in many clients at once, and save the list as a spreadsheet file. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { saveText } from '../study/exportFiles';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { CLIENT_STAGES, dayText, newClient, type Client } from './clients';
import { SORTS, clientsCsv, parseClientList, type ClientView } from './clientList';
import { usePractice } from './practiceStore';

type Styles = ReturnType<typeof createStyles>;

const Chip: React.FC<{ id: string; label: string; on: boolean; press: () => void; styles: Styles }> = ({ id, label, on, press, styles }) => (
  <TouchableOpacity onPress={press} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]} testID={id}>
    <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
  </TouchableOpacity>
);

const PasteList: React.FC<{ projectId?: string; clients: Client[]; styles: Styles; said: (text: string) => void }> = ({ projectId, clients, styles, said }) => {
  const [text, setText] = useState('');
  const [stage, setStage] = useState<'lead' | 'active'>('lead');
  const found = parseClientList(text, clients.map((c) => c.name));
  const add = () => {
    let added = 0;
    for (const row of [...found.add].reverse()) {
      if (usePractice.getState().add(newClient(row.name, { contact: row.contact, services: row.services, stage }), projectId)) added += 1;
    }
    setText('');
    said(`Added ${added}.${added < found.add.length ? ' The list is full, so the rest were left out.' : ''}`);
  };
  return (
    <View style={styles.box} testID="clients-paste">
      <TextInput value={text} onChangeText={setText} multiline placeholder={'One client per line: name, email or phone, services\nAna Ruiz, ana@example.com, bookkeeping; taxes'}
        placeholderTextColor={styles.meta.color} accessibilityLabel="Client list to add" style={[styles.input, styles.multi]} testID="clients-paste-text" />
      <View style={styles.row}>
        <Chip id="clients-paste-lead" label="Add as leads" on={stage === 'lead'} press={() => setStage('lead')} styles={styles} />
        <Chip id="clients-paste-active" label="Add as clients" on={stage === 'active'} press={() => setStage('active')} styles={styles} />
      </View>
      {text.trim() ? <Text style={styles.meta} testID="clients-paste-preview">{`${found.add.length} to add${found.skipped ? `, ${found.skipped} already listed` : ''}. First: ${found.add[0]?.name ?? 'none'}`}</Text> : null}
      <Button title="Add them" size="small" onPress={add} disabled={!found.add.length} testID="clients-paste-add" />
    </View>
  );
};

export const ClientListTools: React.FC<{ projectId?: string; clients: Client[]; view: ClientView; onView: (view: ClientView) => void }> = ({ projectId, clients, view, onView }) => {
  const styles = useThemedStyles(createStyles);
  const [pasting, setPasting] = useState(false);
  const [note, setNote] = useState('');
  const save = () => {
    saveText(`clients-${dayText(Date.now())}.csv`, clientsCsv(clients))
      .then((where) => setNote(where ? `Saved ${clients.length} to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setNote(`Could not save the file: ${e.message}`));
  };
  const count = (id: string) => clients.filter((c) => id === 'all' || c.stage === id).length;
  return (
    <View style={styles.box}>
      {clients.length > 1 || view.query || view.stage !== 'all' ? (
        <>
          <TextInput value={view.query} onChangeText={(query) => onView({ ...view, query })} placeholder="Search name, contact, service or notes" placeholderTextColor={styles.meta.color}
            accessibilityLabel="Search clients" style={styles.input} testID="clients-search" />
          <View style={styles.row}>
            {[{ id: 'all' as const, label: 'All' }, ...CLIENT_STAGES].map((s) => (
              <Chip key={s.id} id={`clients-stage-${s.id}`} label={`${s.label} (${count(s.id)})`} on={view.stage === s.id} press={() => onView({ ...view, stage: s.id })} styles={styles} />
            ))}
          </View>
          <View style={styles.row}>
            {SORTS.map((s) => <Chip key={s.id} id={`clients-sort-${s.id}`} label={s.label} on={view.sort === s.id} press={() => onView({ ...view, sort: s.id })} styles={styles} />)}
          </View>
        </>
      ) : null}
      <View style={styles.row}>
        <Button title={pasting ? 'Close the list box' : 'Add many from a list'} size="small" variant="ghost" onPress={() => setPasting((v) => !v)} testID="clients-paste-open" />
        {clients.length ? <Button title="Save list as a spreadsheet file" size="small" variant="ghost" onPress={save} testID="clients-export" /> : null}
      </View>
      {pasting ? <PasteList projectId={projectId} clients={clients} styles={styles} said={setNote} /> : null}
      {note ? <Text style={styles.meta} testID="clients-note">{note}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 96, textAlignVertical: 'top' as const },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { SplitView } from '../components/SplitView';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { dueReason, newContact, type Contact } from './contacts';
import { startChatWith } from '../connect/startChat';
import { useNavigation } from '@react-navigation/native';
import { useContacts } from './contactStore';
import { safeFileName, saveText } from '../study/exportFiles';
import { tableToCsv } from '../utils/tableFormat';
import { PersonEditor } from './PersonEditor';
import { localDay } from '../utils/localDay';
import { confirmRemove } from '../utils/confirmRemove';

const day = (ms?: number): string => (ms ? localDay(ms) : 'never');

const checkInAsk = (c: Contact, why: string): string =>
  `Draft a short, friendly message to ${c.name}${c.role ? ` (${c.role})` : ''}. Why now: ${why}.${c.notes.length ? ` Last note: ${c.notes[c.notes.length - 1]}.` : ''} `;

/** The people to keep in touch with. Due people come first. Everything stays on the device. */
export const PeopleScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const contacts = useContacts((s) => s.contacts);
  const { add, log, remove } = useContacts.getState();
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [every, setEvery] = useState('');
  const [note, setNote] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    try {
      setError(null);
      if (!add(newContact(name, { role, everyDays: Number(every) || 0 }))) setError('The list is full. Remove someone first.');
      else { setName(''); setRole(''); setEvery(''); }
    } catch (e) { setError(String((e as Error)?.message || e)); }
  };
  const now = Date.now();
  const navigation = useNavigation<any>();
  const [onlyDue, setOnlyDue] = useState(false);
  const due = contacts.filter((c) => dueReason(c, now) !== null).length;
  const [find, setFind] = useState('');
  const [saved, setSaved] = useState('');
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const ordered = [...contacts].filter((c) => (!onlyDue || due === 0 || dueReason(c, now) !== null) && words.every((w) => `${c.name} ${c.role ?? ''} ${c.nextStep ?? ''}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(dueReason(b, now) !== null) - Number(dueReason(a, now) !== null));
  const saveCsv = () => {
    const rows = [['Name', 'Role', 'Last contact', 'Next step', 'Check in every (days)'], ...contacts.map((c) => [c.name, c.role ?? '', day(c.lastContact), c.nextStep ?? '', c.everyDays ? String(c.everyDays) : ''])];
    saveText(safeFileName('people', 'csv'), tableToCsv(rows))
      .then((where) => { setError(where ? '' : 'Not saved.'); setSaved(where ? `Saved to ${where}.` : ''); })
      .catch((e: Error) => setError(e.message));
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="People" />
      <SplitView testID="people-screen" side={<>
        <TextInput value={name} onChangeText={setName} placeholder="Name" style={styles.input} accessibilityLabel="Name" testID="people-name" />
        <TextInput value={role} onChangeText={setRole} placeholder="Who they are, such as client or cousin" style={styles.input} accessibilityLabel="Role" testID="people-role" />
        <TextInput value={every} onChangeText={setEvery} placeholder="Check in every how many days (optional)" keyboardType="number-pad" style={styles.input} accessibilityLabel="Check in every days" testID="people-every" />
        <Button title="Add person" onPress={save} disabled={!name.trim()} testID="people-add" />
        {!!error && <Text style={styles.error}>{error}</Text>}
        {contacts.length > 1 ? <TextInput value={find} onChangeText={setFind} placeholder="Search by name, role or next step" style={styles.input} accessibilityLabel="Search people" testID="people-search" /> : null}
        {contacts.length ? <Button title="Save the list as a spreadsheet file" variant="ghost" onPress={saveCsv} testID="people-export" /> : null}
        {saved ? <Text style={styles.meta} testID="people-saved">{saved}</Text> : null}
      </>}>
        {contacts.length > 0 && ordered.length === 0 ? <Text style={styles.meta}>No one matches that search.</Text> : null}
        {due > 0 && <Button title={onlyDue ? 'Show everyone' : `Show who is due (${due})`} variant="outline" size="small" onPress={() => setOnlyDue(!onlyDue)} testID="people-due-only" />}
        {contacts.length === 0 && <EmptyState icon="users" title="No one saved yet" body="Add a person above, then log what was said so Atlantis can remind you when it is time to check in." testID="people-empty" />}
        <View style={styles.grid}>
        {ordered.map((c) => {
          const why = dueReason(c, now);
          return (
            <View key={c.id} style={styles.card} testID={`person-${c.name}`}>
              <Text style={styles.name}>{c.name}{c.role ? ` (${c.role})` : ''}</Text>
              <Text style={styles.meta}>{`Last contact ${day(c.lastContact)}.${c.nextStep ? ` Next: ${c.nextStep}.` : ''}`}</Text>
              {!!why && <Text style={styles.due} testID={`person-due-${c.name}`}>{why}</Text>}
              {!!why && <Button title="Draft a message in chat" variant="outline" size="small" onPress={() => startChatWith(navigation, { starter: checkInAsk(c, why), tools: [] })} testID={`person-draft-${c.name}`} />}
              <PersonEditor key={`${c.id}-${c.role}-${c.nextStep}-${c.nextDate ?? ''}-${c.everyDays}`} contact={c} />
              <TextInput value={note[c.id] ?? ''} onChangeText={(t) => setNote({ ...note, [c.id]: t })} placeholder="What was said" style={styles.input} accessibilityLabel={`Note for ${c.name}`} testID={`person-note-${c.name}`} />
              <View style={styles.row}>
                <Button title="Log contact" onPress={() => { log(c.id, note[c.id] ?? ''); setNote({ ...note, [c.id]: '' }); }} testID={`person-log-${c.name}`} />
                <TouchableOpacity onPress={() => confirmRemove(c.name, () => remove(c.id), 'Their notes and next step are deleted too.')} accessibilityRole="button" accessibilityLabel={`Remove ${c.name}`} testID={`person-remove-${c.name}`}>
                  <Text style={styles.meta}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
        </View>
      </SplitView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm, alignItems: 'flex-start' as const },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md },
  card: { flexGrow: 1, flexBasis: 300, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  due: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
});

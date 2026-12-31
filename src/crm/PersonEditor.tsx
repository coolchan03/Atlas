import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { parseDay, type Contact } from './contacts';
import { useContacts } from './contactStore';
import { DayChips } from '../components/DayChips';

const dayText = (ms?: number): string => (ms ? new Date(ms).toISOString().slice(0, 10) : '');

/** Edit a saved person: who they are, the next step and its date, and how often to check in. */
export const PersonEditor: React.FC<{ contact: Contact }> = ({ contact }) => {
  const styles = useThemedStyles(createStyles);
  const [role, setRole] = useState(contact.role);
  const [step, setStep] = useState(contact.nextStep);
  const [date, setDate] = useState(dayText(contact.nextDate));
  const [every, setEvery] = useState(contact.everyDays ? String(contact.everyDays) : '');
  const [message, setMessage] = useState<string | null>(null);

  const save = () => {
    const when = parseDay(date);
    if (when === null) { setMessage('Write the date as YYYY-MM-DD, for example 2026-12-24.'); return; }
    useContacts.getState().update(contact.id, { role: role.trim(), nextStep: step.trim(), nextDate: when, everyDays: Math.max(0, Math.floor(Number(every) || 0)) });
    setMessage('Saved.');
  };
  const key = contact.name;
  return (
    <View style={styles.box}>
      <TextInput value={role} onChangeText={setRole} placeholder="Who they are" style={styles.input} accessibilityLabel={`Role of ${key}`} testID={`person-edit-role-${key}`} />
      <TextInput value={step} onChangeText={setStep} placeholder="Next step" style={styles.input} accessibilityLabel={`Next step for ${key}`} testID={`person-edit-step-${key}`} />
      <TextInput value={date} onChangeText={setDate} placeholder="Next step date, YYYY-MM-DD" style={styles.input} accessibilityLabel={`Next step date for ${key}`} testID={`person-edit-date-${key}`} />
      <DayChips onPick={setDate} testID={`person-edit-day-${key}`} />
      <TextInput value={every} onChangeText={setEvery} placeholder="Check in every how many days" keyboardType="number-pad" style={styles.input} accessibilityLabel={`Check in days for ${key}`} testID={`person-edit-every-${key}`} />
      <Button title="Save changes" variant="outline" onPress={save} testID={`person-edit-save-${key}`} />
      {!!message && <Text style={styles.meta} testID={`person-edit-message-${key}`}>{message}</Text>}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

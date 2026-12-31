/** Who sits at the table: take seats away, add a role from the list, or write one of your own. The chair always stays. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { Button } from '../components/Button';
import { ROLE_CATALOG } from '../teams/roleCatalog';
import { generateId } from '../utils/generateId';
import type { Role } from './types';

export const MAX_SEATS = 10;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const SeatPicker: React.FC<{ chair: string; seated: Role[]; onChange: (next: Role[]) => void }> = ({ chair, seated, onChange }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [does, setDoes] = useState('');
  const full = seated.length >= MAX_SEATS;
  const free = ROLE_CATALOG.filter((c) => !seated.some((r) => sameName(r.name, c.name) || r.id === c.id));
  const taken = !!name.trim() && seated.some((r) => sameName(r.name, name));
  const addOwn = () => {
    if (!name.trim() || taken || full) return;
    onChange([...seated, { id: generateId(), name: name.trim(), persona: `You are the ${name.trim()}. ${does.trim() || 'Say what matters from that point of view.'}` }]);
    setName(''); setDoes('');
  };
  return (
    <View style={styles.box} testID="seat-picker">
      <Text style={styles.label}>AT THE TABLE ({seated.length})</Text>
      <Text style={styles.hint}>Tap a name to take that seat away. {full ? `The table is full at ${MAX_SEATS}.` : 'More seats means a longer run.'}</Text>
      <View style={styles.chips}>
        {seated.map((r) => (
          <TouchableOpacity key={r.id} testID={`seat-${r.id}`} disabled={r.id === chair} onPress={() => onChange(seated.filter((x) => x.id !== r.id))}
            accessibilityRole="button" accessibilityLabel={r.id === chair ? `${r.name} chairs the table` : `Take away ${r.name}`} style={[styles.chip, styles.on]}>
            <Text style={styles.onText}>{r.id === chair ? `${r.name} (chair)` : r.name}</Text>
            {r.id !== chair && <Icon name="x" size={12} color={colors.background} />}
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity testID="seat-add" onPress={() => setAdding(!adding)} accessibilityRole="button" accessibilityState={{ expanded: adding }} style={styles.toggle}>
        <Icon name={adding ? 'chevron-up' : 'plus'} size={15} color={colors.primary} />
        <Text style={styles.link}>{adding ? 'Close the role list' : 'Add a role'}</Text>
      </TouchableOpacity>
      {adding && (
        <>
          <View style={styles.chips}>
            {free.map((c) => (
              <TouchableOpacity key={c.id} testID={`seat-add-${c.id}`} disabled={full} onPress={() => onChange([...seated, { id: c.id, name: c.name, persona: c.persona }])}
                accessibilityRole="button" accessibilityLabel={`Add ${c.name}`} style={styles.chip}>
                <Text style={styles.chipText}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput value={name} onChangeText={setName} placeholder="Your own role, e.g. Landlord" placeholderTextColor={colors.textMuted} style={styles.input} testID="seat-own-name" accessibilityLabel="Name of your own role" />
          <TextInput value={does} onChangeText={setDoes} multiline placeholder="What this role looks after (optional)" placeholderTextColor={colors.textMuted} style={styles.input} testID="seat-own-does" accessibilityLabel="What your own role looks after" />
          {taken && <Text style={styles.hint}>That name is already at the table.</Text>}
          <Button title="Seat this role" variant="outline" onPress={addOwn} disabled={!name.trim() || taken || full} testID="seat-own-add" />
        </>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  onText: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  toggle: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget },
  link: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, padding: SPACING.sm, minHeight: SIZES.touchTarget },
});

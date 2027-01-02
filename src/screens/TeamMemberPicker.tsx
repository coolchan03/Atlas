/** Adds a member to a team: a ready role from the list, or one the person describes. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { Button } from '../components/Button';
import { ROLE_CATALOG } from '../teams/roleCatalog';
import { teamMember } from '../teams/rolePresets';
import { generateId } from '../utils/generateId';
import { uniqueName } from '../utils/uniqueName';
import type { TeamMember } from '../teams/types';

export const TeamMemberPicker: React.FC<{ members: TeamMember[]; onAdd: (member: TeamMember) => void }> = ({ members, onAdd }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [does, setDoes] = useState('');
  const names = members.map((m) => m.name);
  const add = (memberName: string, instructions: string) => onAdd({ ...teamMember(uniqueName(memberName, names), instructions), id: generateId() });
  const addOwn = () => {
    const ownName = name.trim();
    if (!ownName) return;
    add(ownName, does.trim() || `You are the ${ownName}. Do your part of the task from that point of view.`);
    setName(''); setDoes('');
  };
  return (
    <View testID="team-add-member-box">
      <TouchableOpacity testID="team-add-member" onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={open ? 'Close the role list' : 'Add a member role'} accessibilityState={{ expanded: open }} style={styles.toggle}>
        <Icon name={open ? 'chevron-up' : 'plus'} size={16} color={colors.primary} />
        <Text style={styles.link}>{open ? 'Close the role list' : 'Add a member'}</Text>
      </TouchableOpacity>
      {open && (
        <>
          <View style={styles.chips}>
            {ROLE_CATALOG.filter((c) => !names.includes(c.name)).map((c) => (
              <TouchableOpacity key={c.id} testID={`team-add-role-${c.id}`} onPress={() => add(c.name, c.persona)} accessibilityRole="button" accessibilityLabel={`Add ${c.name}`} style={styles.chip}>
                <Text style={styles.chipText}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.hint}>Or write your own.</Text>
          <TextInput testID="team-own-name" value={name} onChangeText={setName} placeholder="Role name" placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="Name of your own role" />
          <TextInput testID="team-own-does" value={does} onChangeText={setDoes} multiline placeholder="What this member does" placeholderTextColor={colors.textMuted} style={styles.input} accessibilityLabel="What your own role does" />
          <Button title="Add this member" variant="outline" onPress={addOwn} disabled={!name.trim()} testID="team-own-add" />
        </>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  toggle: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget },
  link: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.sm, marginBottom: SPACING.xs },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const, paddingHorizontal: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
});

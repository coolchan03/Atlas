/** One place to see skills that cannot run yet and what each one needs. */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import type { ParsedSkill } from './parseSkill';
import type { SkillRowProps } from './SkillsPacksSection';
import type { SetupNeededEntry } from './skillScreenFilter';

type Colors = ReturnType<typeof useTheme>['colors'];

export interface SkillsSetupSectionProps {
  entries: SetupNeededEntry[];
  colors: Colors;
  onAdd: (skill: ParsedSkill) => void;
  onRemove: (name: string) => void;
  SkillRowComponent: React.ComponentType<SkillRowProps>;
  /** Keep the group open while the person searches or chooses the Needs setup filter. */
  forceOpen?: boolean;
}

export function SkillsSetupSection({ entries, colors, onAdd, onRemove, SkillRowComponent, forceOpen = false }: SkillsSetupSectionProps) {
  const [userOpen, setUserOpen] = useState(false);
  if (!entries.length) return null;
  const open = forceOpen || userOpen;
  const countLine = `${entries.length} skill${entries.length === 1 ? '' : 's'} need${entries.length === 1 ? 's' : ''} setup before ${entries.length === 1 ? 'it' : 'they'} can run.`;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="skill-setup-card">
      <TouchableOpacity
        style={[styles.row, styles.tapRow]}
        onPress={() => setUserOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel="Needs setup skills"
        accessibilityState={{ expanded: open }}
        testID="skill-setup-toggle"
      >
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>Needs setup</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{countLine}</Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </TouchableOpacity>
      {open ? entries.map((entry) => {
        const needs = entry.missing.length ? entry.missing.join(', ') : entry.reason;
        return (
          <View key={entry.skill.name} style={[styles.item, { borderTopColor: colors.border }]} testID={`skill-setup-item-${entry.skill.name}`}>
            <Text style={[styles.meta, { color: colors.error }]} testID={`skill-setup-needs-${entry.skill.name}`}>
              {`/${entry.skill.name}: ${entry.statusLabel}. Needs ${needs}.`}
            </Text>
            <SkillRowComponent
              skill={entry.skill}
              installed={entry.installed}
              colors={colors}
              onAdd={() => onAdd(entry.skill)}
              onRemove={() => onRemove(entry.skill.name)}
              idPrefix="setup-skill"
            />
          </View>
        );
      }) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  tapRow: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
  item: { borderTopWidth: 1, paddingTop: SPACING.sm, gap: SPACING.xs },
});

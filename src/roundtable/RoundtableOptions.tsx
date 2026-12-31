/** Roundtable setup options: answer length, per-role reasoning effort and opt-in per-side research. */
import React from 'react';
import { Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import type { RoundtableFormat } from './formats';
import type { Role } from './types';
import type { AnswerLength } from './types';
import { ANSWER_LABELS } from './engine';
import { RESEARCH_TOGGLE_HINT } from './research';
import {
  EFFORT_LABEL, ROUNDTABLE_THINKING_EFFORTS, type RoundtableThinkingEffort, type RoundtableThinkingMap,
} from './thinking';

const LENGTHS: readonly AnswerLength[] = ['brief', 'standard', 'detailed'];
const LENGTH_HINT: Record<AnswerLength, string> = {
  brief: 'Up to about 700 characters per spoken answer.',
  standard: 'Up to about 1,400 characters per spoken answer.',
  detailed: 'Up to about 2,600 characters per spoken answer.',
};

export const RoundtableOptions: React.FC<{
  format: RoundtableFormat;
  /** Who is at the table, when the person arranged it. */
  roles?: Role[];
  answerLength: AnswerLength;
  onAnswerLength: (value: AnswerLength) => void;
  roleThinking: RoundtableThinkingMap;
  onRoleThinking: (roleId: string, effort: RoundtableThinkingEffort) => void;
  research: boolean;
  onResearch: (value: boolean) => void;
  disabled?: boolean;
}> = ({ format, roles: seated, answerLength, onAnswerLength, roleThinking, onRoleThinking, research, onResearch, disabled = false }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const roles = (seated ?? format.roles('')).filter((role) => !role.human);
  return (
    <View testID="roundtable-options">
      <Text style={styles.label}>ANSWER LENGTH</Text>
      <Text style={styles.hint} testID="roundtable-length-hint">{LENGTH_HINT[answerLength]}</Text>
      <View style={styles.chips}>
        {LENGTHS.map((length) => {
          const on = answerLength === length;
          return (
            <TouchableOpacity
              key={length}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ selected: on, disabled }}
              testID={`roundtable-length-${length}`}
              onPress={() => onAnswerLength(length)}
              style={[styles.chip, on && styles.chipOn, disabled && styles.disabled]}
            >
              <Text style={[styles.chipText, { color: on ? colors.background : colors.text }]}>{ANSWER_LABELS[length]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.label}>REASONING FOR EACH ROLE (OPTIONAL)</Text>
      <Text style={styles.hint}>
        Each role can think before it answers. Thinking takes more time and memory. A role uses thinking only when its model supports it; the transcript marks a turn when the setting was unsupported.
      </Text>
      {roles.map((role) => (
        <View key={role.id} style={styles.roleBox} testID={`roundtable-thinking-row-${role.id}`}>
          <Text style={styles.roleName}>{role.name}</Text>
          <View style={styles.chips}>
            {ROUNDTABLE_THINKING_EFFORTS.map((effort) => {
              const selected = (roleThinking[role.id] ?? 'off') === effort;
              return (
                <TouchableOpacity
                  key={effort}
                  disabled={disabled}
                  accessibilityRole="radio"
                  accessibilityLabel={`${role.name} thinking ${EFFORT_LABEL[effort]}`}
                  accessibilityState={{ selected, disabled }}
                  testID={`roundtable-thinking-${role.id}-${effort}`}
                  onPress={() => onRoleThinking(role.id, effort)}
                  style={[styles.chip, selected && styles.chipOn, disabled && styles.disabled]}
                >
                  <Text style={[styles.chipText, { color: selected ? colors.background : colors.text }]}>{EFFORT_LABEL[effort]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
      <View style={styles.researchRow}>
        <View style={styles.grow}>
          <Text style={styles.roleName}>Research each side independently</Text>
          <Text style={styles.hint} testID="roundtable-research-hint">{RESEARCH_TOGGLE_HINT}</Text>
        </View>
        <Switch accessibilityLabel="Research each side independently" value={research} onValueChange={onResearch} disabled={disabled} testID="roundtable-research" />
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center' as const, justifyContent: 'center' as const },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall },
  disabled: { opacity: 0.5 },
  grow: { flex: 1 },
  roleBox: { gap: SPACING.xs, marginTop: SPACING.xs },
  roleName: { ...TYPOGRAPHY.body, color: colors.text },
  researchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, marginTop: SPACING.md },
});

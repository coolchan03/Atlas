/** Per-role reasoning controls for Teach the AI: each role has its own effort and token budget. */
import React, { useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useAppStore } from '../stores/appStore';
import { llmService } from '../services/llm';
import type { LearnConfig } from './store';
import {
  THINKING_EFFORTS, clampThinkingBudget, normalizeThinkingSetting, thinkingCapabilities,
  type ThinkingEffort, type ThinkingSetting,
} from './roleThinking';
import type { Role } from './engineShared';

const ROLE_LABEL: Record<Role, string> = { learner: 'Learner', judge: 'Judge', manager: 'Manager' };
const EFFORT_LABEL: Record<ThinkingEffort, string> = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High' };
const ROLES: readonly Role[] = ['learner', 'judge', 'manager'];

function nativeThinkingSupport(loaded: boolean): boolean | undefined {
  if (!loaded) return undefined;
  const probe = llmService as unknown as { supportsThinking?: () => boolean };
  return typeof probe.supportsThinking === 'function' ? probe.supportsThinking() : false;
}

const BudgetInput: React.FC<{ role: Role; value: number; disabled: boolean; onCommit: (value: number) => void }> = ({ role, value, disabled, onCommit }) => {
  const { colors } = useTheme();
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const commit = () => {
    const next = clampThinkingBudget(draft.replace(/[^0-9]/g, ''));
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };
  return (
    <View style={styles.budgetRow}>
      <Text style={[styles.budgetLabel, { color: colors.textSecondary }]}>Token budget</Text>
      <TextInput
        value={draft}
        onChangeText={(text) => setDraft(text.replace(/[^0-9]/g, '').slice(0, 4))}
        onBlur={commit}
        onSubmitEditing={commit}
        editable={!disabled}
        keyboardType="number-pad"
        maxLength={4}
        accessibilityLabel={`${ROLE_LABEL[role]} token budget`}
        testID={`learning-thinking-${role}-budget`}
        style={[styles.budgetInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      <Text style={[styles.hint, { color: colors.textSecondary }]}>128 to 8192 tokens</Text>
    </View>
  );
};

export const RoleThinkingPanel: React.FC<{
  cfg: LearnConfig; disabled?: boolean; onChange: (patch: Partial<LearnConfig>) => void;
}> = ({ cfg, disabled = false, onChange }) => {
  const { colors } = useTheme();
  const themed = useThemedStyles(createStyles);
  const models = useAppStore((s) => s.downloadedModels);
  const loadedId = useAppStore((s) => s.loadedTextModelId);
  const activeId = useAppStore((s) => s.activeModelId);

  return (
    <View testID="learning-thinking-panel" style={themed.panel}>
      <Text style={[themed.title, { color: colors.text }]}>Thinking for each role</Text>
      <Text style={[themed.hint, { color: colors.textSecondary }]}>
        Each role can reason before it answers, with its own effort and token budget. Thinking takes more time and memory. Unsupported models run with thinking off; the status below says so.
      </Text>
      {ROLES.map((role) => {
        const key = `${role}Thinking` as const;
        const setting = normalizeThinkingSetting(cfg[key]);
        const selectedId = cfg[`${role}ModelId`] || activeId || models[0]?.id;
        const model = models.find((m) => m.id === selectedId);
        const engine = model?.engine;
        const caps = thinkingCapabilities({ engine, supportsNative: engine === 'litert' ? false : nativeThinkingSupport(loadedId === selectedId) });
        const statusColor = caps.checked && !caps.supported ? colors.textSecondary : colors.primary;
        const update = (patch: Partial<ThinkingSetting>) => onChange({ [key]: { ...setting, ...patch } });
        return (
          <View key={role} style={[themed.roleBox, { borderColor: colors.border }]}>
            <View style={styles.roleHead}>
              <Text style={[themed.roleName, { color: colors.text }]}>{ROLE_LABEL[role]}</Text>
              <Icon name={caps.checked && caps.supported ? 'zap' : 'info'} size={14} color={statusColor} />
              <Text testID={`learning-thinking-${role}-support`} style={[styles.support, { color: statusColor }]}>{caps.reason}</Text>
            </View>
            <View style={styles.efforts}>
              {THINKING_EFFORTS.map((effort) => {
                const on = setting.effort === effort;
                return (
                  <TouchableOpacity
                    key={effort}
                    disabled={disabled}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on, disabled }}
                    accessibilityLabel={`${ROLE_LABEL[role]} thinking effort ${EFFORT_LABEL[effort]}`}
                    testID={`learning-thinking-${role}-${effort}`}
                    onPress={() => update({ effort })}
                    style={[styles.effort, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface }, disabled && styles.disabled]}
                  >
                    <Text style={[styles.effortText, { color: on ? colors.background : colors.text }]}>{EFFORT_LABEL[effort]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {setting.effort !== 'off' && (
              <BudgetInput role={role} value={setting.budgetTokens} disabled={disabled} onCommit={(budgetTokens) => update({ budgetTokens })} />
            )}
          </View>
        );
      })}
    </View>
  );
};

const styles = {
  roleHead: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  support: { ...TYPOGRAPHY.meta, flexShrink: 1 },
  efforts: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  effort: { minHeight: SIZES.touchTarget, minWidth: 64, paddingHorizontal: SPACING.md, borderRadius: 16, borderWidth: 1, alignItems: 'center' as const, justifyContent: 'center' as const },
  effortText: { ...TYPOGRAPHY.bodySmall },
  disabled: { opacity: 0.5 },
  budgetRow: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  budgetLabel: { ...TYPOGRAPHY.meta },
  budgetInput: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, minWidth: 84, minHeight: SIZES.touchTarget, textAlign: 'center' as const, paddingHorizontal: SPACING.sm },
  hint: { ...TYPOGRAPHY.meta },
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  panel: { gap: SPACING.sm, marginTop: SPACING.sm },
  title: { ...TYPOGRAPHY.label },
  roleBox: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  roleName: { ...TYPOGRAPHY.body },
  ...styles,
  hint: { ...styles.hint, color: colors.textSecondary },
});

/**
 * One installed text-model row shared by the Models hub. Load, unload, use, test, delete and the
 * tool-budget override all live here, so every entry point shows the same state and the same actions.
 */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useThemedStyles, useTheme } from '../../theme';
import type { ThemeColors } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../design/tokens';
import { acceleratorBadge } from '../../platform/featureSupport';
import { formatBytes } from '../../utils/formatBytes';
import { STATE_LABELS, type ModelState } from '../../modelManager/modelManager';
import { modelTierResolution, type ModelTier } from '../../services/tools/modelToolBudget';
import type { DownloadedModel } from '../../types';

export const MODEL_TIER_CHOICES: ReadonlyArray<readonly [string, ModelTier | null]> = [
  ['Auto', null], ['Limited', 'tiny'], ['Balanced', 'small'], ['Expanded', 'standard'],
];

const TIER_LABEL: Record<ModelTier, string> = { tiny: 'Limited', small: 'Balanced', standard: 'Expanded' };

export interface ModelManagerRowProps {
  model: DownloadedModel;
  /** Friendly name shown in place of the file-based model name, when one is set. */
  displayName?: string;
  state: ModelState;
  /** Saved override for this model, or null when the automatic tier is used. */
  chosenTier: ModelTier | null;
  busy?: boolean;
  error?: string | null;
  onLoad: () => void;
  onUnload: () => void;
  onUse: () => void;
  onTest: () => void;
  onDelete: () => void;
  onTierChange: (tier: ModelTier | null) => void;
}

function visionLabel(model: DownloadedModel): string | null {
  if (model.engine !== 'llama') return null;
  if (model.mmProjPath && !model.mmProjDisabled) return 'Vision file attached';
  if (model.mmProjPath && model.mmProjDisabled) return 'Vision file off';
  return 'No vision file';
}

function tierSourceLabel(chosenTier: ModelTier | null, source: string): string {
  if (chosenTier) return ' (your choice)';
  if (source === 'gguf-metadata') return ' (from model metadata)';
  if (source === 'override') return ' (your choice)';
  return ' (estimated)';
}

/** One installed model: state, files, tool budget, and its actions. Presentational; callers run the work. */
export const ModelManagerRow: React.FC<ModelManagerRowProps> = ({
  model, displayName, state, chosenTier, busy = false, error = null,
  onLoad, onUnload, onUse, onTest, onDelete, onTierChange,
}) => {
  const { colors, shape } = useTheme();
  const styles = useThemedStyles(createStyles);
  const name = displayName?.trim() || model.name;
  const resolution = modelTierResolution(model);
  const loaded = state === 'loaded';
  const loading = state === 'loading';
  const vision = visionLabel(model);
  const engine = model.engine === 'litert' ? 'LiteRT' : 'llama.cpp';
  const buttonRadius = radius('md', shape.radius);
  const primary = [styles.button, styles.primaryButton, { borderColor: colors.primary, backgroundColor: colors.primary, borderRadius: buttonRadius }];
  const plain = [styles.button, { borderColor: colors.border, borderRadius: buttonRadius }];
  const danger = [styles.button, { borderColor: colors.error, borderRadius: buttonRadius }];

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: buttonRadius }]} testID={`model-row-${model.id}`}>
      <View style={styles.titleLine}>
        <Icon name={loaded ? 'check-circle' : 'cpu'} size={SIZES.icon.md} color={loaded ? colors.primary : colors.textSecondary} />
        <Text style={[styles.label, styles.flex, { color: colors.text }]} numberOfLines={1}>{name}</Text>
        {loading ? <Text style={[styles.meta, { color: colors.textSecondary }]}>Loading…</Text> : null}
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {STATE_LABELS[state]} · {formatBytes(model.fileSize)}{model.quantization ? ` · ${model.quantization}` : ''} · {engine} · {acceleratorBadge()}
      </Text>
      {vision ? <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`model-vision-${model.id}`}>{vision}</Text> : null}
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`model-tier-${model.id}`}>
        Tool budget: {TIER_LABEL[resolution.tier]}{tierSourceLabel(chosenTier, resolution.source)}
      </Text>
      {!!resolution.overrideWarning && <Text style={[styles.meta, { color: colors.textMuted }]}>{resolution.overrideWarning}</Text>}
      {!chosenTier && resolution.warnings.length > 0 && (
        <Text style={[styles.meta, { color: colors.textMuted }]}>{resolution.warnings[resolution.warnings.length - 1]}</Text>
      )}
      {error ? <Text style={[styles.meta, { color: colors.error }]} testID={`model-error-${model.id}`}>{error}</Text> : null}
      <View style={styles.tierRow} accessibilityRole="radiogroup" accessibilityLabel={`Tool budget for ${name}`}>
        {MODEL_TIER_CHOICES.map(([label, value]) => {
          const selected = value === null ? chosenTier === null : chosenTier === value;
          return (
            <TouchableOpacity
              key={label}
              testID={`model-tier-${model.id}-${value ?? 'auto'}`}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: busy }}
              disabled={busy}
              accessibilityLabel={`${label} tool budget for ${name}`}
              onPress={() => onTierChange(value)}
              style={[styles.tierButton, { borderColor: selected ? colors.primary : colors.border }, selected && { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.tierText, { color: selected ? colors.background : colors.text }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.actions}>
        {loaded
          ? (
            <TouchableOpacity testID={`model-unload-${model.id}`} accessibilityRole="button" accessibilityLabel={`Unload ${name}`} onPress={onUnload} disabled={busy} style={plain}>
              <Icon name="square" size={14} color={colors.text} />
              <Text style={[styles.buttonText, { color: colors.text }]}>Unload</Text>
            </TouchableOpacity>
          )
          : (
            <TouchableOpacity testID={`model-load-${model.id}`} accessibilityRole="button" accessibilityLabel={`Load ${name}`} onPress={onLoad} disabled={busy} style={primary}>
              <Icon name="play" size={14} color={colors.background} />
              <Text style={[styles.buttonText, { color: colors.background }]}>Load</Text>
            </TouchableOpacity>
          )}
        {state === 'installed' ? (
          <TouchableOpacity testID={`model-select-${model.id}`} accessibilityRole="button" accessibilityLabel={`Use ${name} for new chats`} onPress={onUse} disabled={busy} style={plain}>
            <Icon name="check" size={14} color={colors.text} />
            <Text style={[styles.buttonText, { color: colors.text }]}>Use for new chats</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity testID={`model-test-${model.id}`} accessibilityRole="button" accessibilityLabel={`Test ${name}`} onPress={onTest} disabled={busy} style={plain}>
          <Icon name="activity" size={14} color={colors.text} />
          <Text style={[styles.buttonText, { color: colors.text }]}>Test</Text>
        </TouchableOpacity>
        <TouchableOpacity testID={`model-delete-${model.id}`} accessibilityRole="button" accessibilityLabel={`Delete ${name}`} onPress={onDelete} disabled={busy} style={danger}>
          <Icon name="trash-2" size={14} color={colors.error} />
          <Text style={[styles.buttonText, { color: colors.error }]}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  flex: { flex: 1 },
  titleLine: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginTop: SPACING.xs },
  tierRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginTop: SPACING.xs },
  tierButton: { borderWidth: 1, borderRadius: 999, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  tierText: { ...TYPOGRAPHY.meta },
  button: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  primaryButton: {},
  buttonText: { ...TYPOGRAPHY.label, fontWeight: '400' as const },
});

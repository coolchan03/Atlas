/**
 * Installed text-model management inside the Models hub: memory use, load and unload, use for new
 * chats, test, delete, load errors and the tool-budget override. One panel, one set of actions.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemedStyles, useTheme } from '../../theme';
import type { ThemeColors } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../design/tokens';
import { useAppStore } from '../../stores/appStore';
import { activeModelService } from '../../services/activeModelService';
import { formatBytes } from '../../utils/formatBytes';
import { memoryLine, modelState, sortModels, speedLine } from '../../modelManager/modelManager';
import { confirmDeleteInstalledTextModel } from '../../modelManager/modelActions';
import { useModelTierOverrides } from '../../services/models/modelTierOverrides';
import { ModelManagerRow } from './ModelManagerRow';
import type { ModelTier } from '../../services/tools/modelToolBudget';
import type { DownloadedModel } from '../../types';

type ResourceUsage = Awaited<ReturnType<typeof activeModelService.getResourceUsage>>;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

export interface InstalledModelsPanelProps {
  /** Replace the default delete flow (for example with My Models' verified deletion). */
  onDeleteModel?: (model: DownloadedModel) => void;
  /** Extra per-model controls shown under the shared row (nickname, storage move, attachments). */
  renderModelExtras?: (model: DownloadedModel) => React.ReactNode;
  /** Friendly names keyed by model id. */
  nicknames?: Record<string, string>;
  /** Heading for the installed list. */
  heading?: string;
  /** Optional line under the heading. */
  subtitle?: string;
}

export const InstalledModelsPanel: React.FC<InstalledModelsPanelProps> = ({
  onDeleteModel, renderModelExtras, nicknames, heading, subtitle,
}) => {
  const { colors, shape } = useTheme();
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation<any>();
  const models = useAppStore((s) => s.downloadedModels);
  const activeId = useAppStore((s) => s.activeModelId);
  const loadedId = useAppStore((s) => s.loadedTextModelId);
  const overrides = useModelTierOverrides((s) => s.overrides);
  const setOverride = useModelTierOverrides((s) => s.setOverride);
  useEffect(() => { void useModelTierOverrides.getState().hydrate(); }, []);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [usage, setUsage] = useState<ResourceUsage | null>(null);
  const refresh = useCallback(() => { activeModelService.getResourceUsage().then(setUsage).catch(() => setUsage(null)); }, []);
  useEffect(() => { refresh(); return activeModelService.subscribe(() => refresh()); }, [refresh]);

  const busy = busyId !== null;
  const run = async (id: string, job: () => Promise<unknown>) => {
    setBusyId(id);
    setLoadError(null);
    setRowErrors((prev) => withoutKey(prev, id));
    try { await job(); }
    catch (error) { const message = messageOf(error); setRowErrors((prev) => ({ ...prev, [id]: message })); setLoadError(message); }
    finally { setBusyId(null); refresh(); }
  };
  const changeTier = (id: string, tier: ModelTier | null) => { void run(`${id}-tier`, () => setOverride(id, tier)); };
  const askDelete = (model: DownloadedModel) => {
    if (onDeleteModel) { onDeleteModel(model); return; }
    confirmDeleteInstalledTextModel({
      model, activeId,
      onDeleted: () => { setRowErrors((prev) => withoutKey(prev, model.id)); refresh(); },
      onError: (message) => { setRowErrors((prev) => ({ ...prev, [model.id]: message })); setLoadError(message); },
    });
  };

  const ctx = { activeId, loadedId, loading: busy };
  const speed = speedLine(activeModelService.getPerformanceStats?.() ?? null);
  const card = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }];
  const actionStyle = [styles.button, { borderColor: colors.border, borderRadius: radius('md', shape.radius) }];

  return (
    <View style={styles.panel} testID="installed-models-panel">
      <View style={card} testID="model-memory">
        <Text style={[styles.label, { color: colors.text }]}>Memory</Text>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{memoryLine(usage, formatBytes)}</Text>
        {speed ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{speed}</Text> : null}
        {loadedId ? (
          <TouchableOpacity
            testID="model-unload-all"
            accessibilityRole="button"
            accessibilityLabel="Unload all loaded models to free memory"
            disabled={busy}
            onPress={() => { void run('all', () => activeModelService.unloadAllModels(true)); }}
            style={[actionStyle, { alignSelf: 'flex-start' as const }]}
          >
            <Text style={[styles.buttonText, { color: colors.text }]}>Unload to free memory</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {loadError ? (
        <View style={card} testID="model-error" accessibilityLiveRegion="polite">
          <Text style={[styles.label, { color: colors.error }]}>The model action did not finish</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{loadError}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Try unloading other models, a smaller model, or the test screen below.</Text>
        </View>
      ) : null}
      <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">{heading ?? `Installed text models (${models.length})`}</Text>
      {!!subtitle && <Text style={[styles.meta, { color: colors.textMuted }]} testID="installed-models-subtitle">{subtitle}</Text>}
      {!models.length && <Text style={[styles.meta, { color: colors.textMuted }]} testID="model-none">No models yet. Download one on the Discover tab, or import a file from Installed.</Text>}
      {sortModels(models, ctx).map((m) => (
        <View key={m.id} style={styles.rowGroup}>
          <ModelManagerRow
            model={m}
            displayName={nicknames?.[m.id]}
            state={busyId === m.id ? 'loading' : modelState(m.id, ctx)}
            chosenTier={overrides[m.id] ?? null}
            busy={busy}
            error={rowErrors[m.id] ?? null}
            onLoad={() => { void run(m.id, async () => { activeModelService.selectTextModel(m.id); await activeModelService.loadTextModel(m.id); }); }}
            onUnload={() => { void run(m.id, () => activeModelService.unloadTextModel(true)); }}
            onUse={() => { void run(m.id, async () => { activeModelService.selectTextModel(m.id); }); }}
            onTest={() => navigation.navigate('ModelTest', { modelId: m.id })}
            onDelete={() => askDelete(m)}
            onTierChange={(tier) => changeTier(m.id, tier)}
          />
          {renderModelExtras?.(m)}
        </View>
      ))}
      {busy && busyId !== 'all' ? <ActivityIndicator color={colors.primary} accessibilityLabel="Working on the model list" /> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  panel: { gap: SPACING.sm },
  rowGroup: { gap: SPACING.xs },
  card: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  label: { ...TYPOGRAPHY.label, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  heading: { ...TYPOGRAPHY.meta, textTransform: 'uppercase' as const, marginTop: SPACING.sm },
  button: { borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  buttonText: { ...TYPOGRAPHY.label, fontWeight: '400' as const },
});

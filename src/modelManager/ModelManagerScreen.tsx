/**
 * Model Manager (addendum part 7): one screen for the models on this device, without a chat or a terminal. It uses the
 * existing model service for loading, unloading and memory, and links to the existing screens for downloads, imports,
 * storage location, performance settings and troubleshooting rather than rebuilding them.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { DestinationList, type Destination } from '../shell/DestinationList';
import { go, goTab } from '../shell/destinations';
import { useAppStore } from '../stores/appStore';
import { activeModelService } from '../services/activeModelService';
import { formatBytes } from '../utils/formatBytes';
import { STATE_LABELS, memoryLine, modelState, sortModels, speedLine } from './modelManager';
import { modelTierResolution } from '../services/tools/modelToolBudget';
import { useModelTierOverrides } from '../services/models/modelTierOverrides';

const TIER_CHOICES: ReadonlyArray<readonly [string, 'tiny' | 'small' | 'standard' | null]> = [
  ['Auto', null], ['Tiny', 'tiny'], ['Small', 'small'], ['Standard', 'standard'],
];

export const ModelManagerScreen: React.FC = () => {
  const { colors, shape } = useTheme();
  const navigation = useNavigation<any>();
  const models = useAppStore((s) => s.downloadedModels);
  const activeId = useAppStore((s) => s.activeModelId);
  const loadedId = useAppStore((s) => s.loadedTextModelId);
  const tierOverrides = useModelTierOverrides((s) => s.overrides);
  const setTierOverride = useModelTierOverrides((s) => s.setOverride);
  useEffect(() => { void useModelTierOverrides.getState().hydrate(); }, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof activeModelService.getResourceUsage>> | null>(null);
  const refresh = useCallback(() => { activeModelService.getResourceUsage().then(setUsage).catch(() => setUsage(null)); }, []);
  useEffect(() => { refresh(); return activeModelService.subscribe(() => refresh()); }, [refresh]);

  const run = async (id: string, job: () => Promise<unknown>) => {
    setBusy(id); setError(null);
    try { await job(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); refresh(); }
  };
  const ctx = { activeId, loadedId, loading: !!busy };
  const speed = speedLine(activeModelService.getPerformanceStats?.() ?? null);
  const card = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }];
  const button = ([label, testID, onPress, primary = false]: [string, string, () => void, boolean?]) => (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={!!busy}
      style={[styles.button, { borderColor: primary ? colors.primary : colors.border, borderRadius: radius('md', shape.radius) }, primary && { backgroundColor: colors.primary }]}>
      <Text style={[styles.buttonText, { color: primary ? colors.background : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
  const more: Destination[] = [
    { id: 'download', title: 'Download a model', description: 'Browse models that fit this device', icon: 'download', onPress: () => goTab('ModelsTab') },
    { id: 'installed', title: 'Files, import and storage', description: 'Import a model file, nicknames, image and speech models, SD card', icon: 'hard-drive', onPress: () => go('MyModels') },
    { id: 'performance', title: 'Performance settings', description: 'Threads, context size, GPU and speed', icon: 'sliders', onPress: () => go('ModelSettings') },
    { id: 'troubleshoot', title: 'Troubleshooting', description: 'Check that models load and answer on this device', icon: 'activity', onPress: () => go('SelfCheck') },
  ];

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Model manager" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ScrollView contentContainerStyle={styles.content} testID="model-manager">
        <View style={card} testID="model-memory">
          <Text style={[styles.label, { color: colors.text }]}>Memory</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{memoryLine(usage, formatBytes)}</Text>
          {speed ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{speed}</Text> : null}
          {loadedId ? button(['Unload to free memory', 'model-unload-all', () => run('all', () => activeModelService.unloadAllModels(true))]) : null}
        </View>
        {error ? (
          <View style={card} testID="model-error" accessibilityLiveRegion="polite">
            <Text style={[styles.label, { color: colors.error }]}>The model could not load</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{error}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Try unloading other models, a smaller model, or Troubleshooting below.</Text>
          </View>
        ) : null}
        <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">Installed text models ({models.length})</Text>
        {!models.length && <Text style={[styles.meta, { color: colors.textMuted }]} testID="model-none">No models yet. Download one or import a file below.</Text>}
        {sortModels(models, ctx).map((m) => {
          const state = busy === m.id ? 'loading' : modelState(m.id, ctx);
          const resolution = modelTierResolution(m);
          const chosen = tierOverrides[m.id] ?? null;
          return (
            <View key={m.id} style={card} testID={`model-row-${m.id}`}>
              <View style={styles.titleLine}>
                <Icon name={state === 'loaded' ? 'check-circle' : 'cpu'} size={SIZES.icon.md} color={state === 'loaded' ? colors.primary : colors.textSecondary} />
                <Text style={[styles.label, styles.flex, { color: colors.text }]} numberOfLines={1}>{m.name}</Text>
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>{STATE_LABELS[state]} · {formatBytes(m.fileSize)}{m.quantization ? ` · ${m.quantization}` : ''}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`model-tier-${m.id}`}>
                Tool budget: {resolution.tier}{chosen ? ' (your choice)' : resolution.source === 'gguf-metadata' ? ' (from model metadata)' : ' (estimated)'}
              </Text>
              {!!resolution.overrideWarning && <Text style={[styles.meta, { color: colors.textMuted }]}>{resolution.overrideWarning}</Text>}
              {!chosen && resolution.warnings.length > 0 && <Text style={[styles.meta, { color: colors.textMuted }]}>{resolution.warnings[resolution.warnings.length - 1]}</Text>}
              <View style={styles.tierRow} accessibilityRole="radiogroup" accessibilityLabel={`Tool budget for ${m.name}`}>
                {TIER_CHOICES.map(([label, value]) => {
                  const selected = value === null ? chosen === null : chosen === value;
                  return (
                    <TouchableOpacity key={label} testID={`model-tier-${m.id}-${label.toLowerCase()}`} accessibilityRole="radio"
                      accessibilityState={{ selected, disabled: !!busy }} disabled={!!busy}
                      accessibilityLabel={`${label} tool budget for ${m.name}`}
                      onPress={() => run(`${m.id}-tier`, () => setTierOverride(m.id, value))}
                      style={[styles.tierButton, { borderColor: selected ? colors.primary : colors.border }, selected && { backgroundColor: colors.primary }]}>
                      <Text style={[styles.tierText, { color: selected ? colors.background : colors.text }]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.actions}>
                {state === 'loaded'
                  ? button(['Unload', `model-unload-${m.id}`, () => run(m.id, () => activeModelService.unloadTextModel(true))])
                  : button(['Load', `model-load-${m.id}`, () => run(m.id, async () => { activeModelService.selectTextModel(m.id); await activeModelService.loadTextModel(m.id); }), true])}
                {state === 'installed' ? button(['Use for new chats', `model-select-${m.id}`, () => activeModelService.selectTextModel(m.id)]) : null}
              </View>
            </View>
          );
        })}
        <DestinationList heading="More" items={more} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.xxl },
  card: { borderWidth: StyleSheet.hairlineWidth, padding: SPACING.md, gap: SPACING.xs },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label },
  meta: { ...TYPOGRAPHY.meta },
  heading: { ...TYPOGRAPHY.meta, textTransform: 'uppercase', marginTop: SPACING.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  tierRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  tierButton: { borderWidth: 1, borderRadius: 999, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  tierText: { ...TYPOGRAPHY.meta },
  button: { borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  buttonText: { ...TYPOGRAPHY.label },
});

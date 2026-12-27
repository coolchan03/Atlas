/** Model and backend suitability: loaded state, memory, context, quantization, platform fit and measured reliability (H13). */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { useModelMeasurements } from '../agents/modelRouting';
import { describeModelSuitability, liveSuitabilityInput, suitabilityNotes } from './modelSuitability';

export const ModelSuitabilityPanel: React.FC = () => {
  const { colors } = useTheme();
  // Subscriptions make the panel re-render and recompute after a model switch; the old useMemo([]) kept stale rows.
  useAppStore((state) => state.loadedTextModelId);
  useAppStore((state) => state.downloadedModels);
  useRemoteServerStore((state) => state.activeRemoteTextModelId);
  useRemoteServerStore((state) => state.discoveredModels);
  useModelMeasurements((state) => state.models);
  const input = liveSuitabilityInput();
  const rows = describeModelSuitability(input);
  const notes = suitabilityNotes(input.recommendation);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="model-suitability">
      <Text style={[styles.title, { color: colors.text }]}>Model suitability</Text>
      {input.recommendation.chosen
        ? <Text style={[styles.meta, { color: colors.text }]} testID="suitability-pick">Recommended with the default preferences: {input.recommendation.chosen.name}.</Text>
        : <Text style={[styles.meta, { color: colors.textSecondary }]}>No model is available to recommend yet.</Text>}
      {notes.map((note) => <Text key={note} style={[styles.meta, { color: colors.textSecondary }]}>{note}</Text>)}
      {rows.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]}>No local or remote models are listed yet.</Text>}
      {rows.map((row) => (
        <View key={row.id} style={[styles.row, { borderColor: colors.border }]} testID={`suitability-row-${row.id}`}>
          <Text style={[styles.meta, { color: colors.text }]}>
            {row.name} · {row.kindLabel}{row.loaded ? ' · loaded now' : ''}{row.recommended ? ' · recommended' : ''}{row.available ? '' : ' · not available'}
          </Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Platform: {row.platform}. Quantization: {row.quantization}. Memory: {row.memory}. Context: {row.context}.</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Tool reliability: {row.toolReliability}. Quality: {row.quality}. Speed: {row.latency}.</Text>
          {row.notes.map((note) => <Text key={note} style={[styles.meta, { color: colors.textMuted }]}>{note}</Text>)}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
});

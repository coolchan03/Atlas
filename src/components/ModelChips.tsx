import React from 'react';
import { StyleSheet, ScrollView, Text, TouchableOpacity } from 'react-native';
import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { displayModelName } from '../stores/remoteServerHelpers';
import { FONT_SIZE, SPACING } from '../constants';

const chipStyles = StyleSheet.create({
  scroller: { marginBottom: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: 7, borderRadius: 16, marginRight: SPACING.sm },
  chipWidth: { maxWidth: 280 },
  chipText: { fontSize: FONT_SIZE.compact },
  empty: { fontSize: FONT_SIZE.compact, paddingVertical: 7 },
});

interface ModelChipItem {
  key: string;
  id: string;
  label: string;
  /** Set only for a remote model; shown in the accessibility label and test ID. */
  serverName?: string;
}

export interface ModelChipsProps {
  value: string;
  onChange: (id: string) => void;
  colors: any;
  emptyLabel?: string;
  disabled?: boolean;
  /** Also list text models on connected remote servers. Off by default for local-only callers. */
  includeRemote?: boolean;
}

/** Horizontal chip picker of downloaded text models and, when asked, remote server models. '' = "Current model". */
export function ModelChips({ value, onChange, colors, emptyLabel = 'Current model', disabled, includeRemote = false }: ModelChipsProps) {
  const models = useAppStore((s) => s.downloadedModels);
  const remoteServers = useRemoteServerStore((s) => s.servers);
  const discoveredModels = useRemoteServerStore((s) => s.discoveredModels);

  const localItems: ModelChipItem[] = models.map((m) => ({ key: `local:${m.id}`, id: m.id, label: m.name }));
  const seenIds = new Set(localItems.map((item) => item.id));
  const remoteItems: ModelChipItem[] = includeRemote
    ? remoteServers.flatMap((server) => {
      const serverName = server.name?.trim() || 'Remote server';
      const list = discoveredModels[server.id] ?? [];
      return list.flatMap((model) => {
        if (!model?.id || seenIds.has(model.id)) return [];
        seenIds.add(model.id);
        const modelName = (model.name && model.name.trim()) || displayModelName(model.id);
        return [{ key: `remote:${server.id}:${model.id}`, id: model.id, label: `${modelName} · ${serverName}`, serverName }];
      });
    })
    : [];
  const items: ModelChipItem[] = [{ key: 'current', id: '', label: emptyLabel }, ...localItems, ...remoteItems];
  const emptyText = includeRemote
    ? 'No models found. Download a local model or connect a remote server.'
    : 'No models downloaded yet. Open Models to download one.';
  const onPrimary = colors.onPrimary ?? colors.background;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={chipStyles.scroller}>
      {items.map((m) => {
        const on = m.id === value;
        const testID = m.key === 'current'
          ? 'model-chip-current'
          : m.key.startsWith('remote:')
            ? `model-chip-remote-${m.id}`
            : `model-chip-local-${m.id}`;
        return (
          <TouchableOpacity
            key={m.key}
            testID={testID}
            disabled={disabled}
            onPress={() => onChange(m.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: !!disabled }}
            accessibilityLabel={m.serverName ? `${m.label.split(' · ')[0]} on ${m.serverName}` : m.label}
            style={[chipStyles.chip, { backgroundColor: on ? colors.primary : colors.surface }, chipStyles.chipWidth]}
          >
            <Text numberOfLines={1} style={[{ color: on ? onPrimary : colors.text }, chipStyles.chipText]}>{m.label}</Text>
          </TouchableOpacity>
        );
      })}
      {models.length === 0 && remoteItems.length === 0 && (
        <Text style={[chipStyles.empty, { color: colors.textMuted }]} testID="model-chips-empty">{emptyText}</Text>
      )}
    </ScrollView>
  );
}

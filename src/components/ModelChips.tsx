import React from 'react';
import { StyleSheet, ScrollView, Text, TouchableOpacity } from 'react-native';
import { useAppStore } from '../stores/appStore';
import { EmptyState } from './EmptyState';
import { ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING } from '../constants';

const COLOR_FFF = ON_COLOR;
const chipStyles = StyleSheet.create({
  scroller: { marginBottom: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: 7, borderRadius: 16, marginRight: SPACING.sm },
  chipWidth: { maxWidth: 260 },
  chipText: { fontSize: FONT_SIZE.compact },
});


/** Horizontal chip picker of downloaded text models. '' = "Current model". */
export function ModelChips({ value, onChange, colors, emptyLabel = 'Current model', disabled }: {
  value: string; onChange: (id: string) => void; colors: any; emptyLabel?: string; disabled?: boolean;
}) {
  const models = useAppStore((s) => s.downloadedModels);
  const items = [{ id: '', name: emptyLabel }, ...models.map((m) => ({ id: m.id, name: m.name }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={chipStyles.scroller}>
      {items.map((m) => {
        const on = m.id === value;
        return (
          <TouchableOpacity
            key={m.id || 'current'}
            disabled={disabled}
            onPress={() => onChange(m.id)}
            style={[chipStyles.chip, { backgroundColor: on ? colors.primary : colors.surface }, chipStyles.chipWidth]}
          >
            <Text numberOfLines={1} style={[{ color: on ? COLOR_FFF : colors.text }, chipStyles.chipText]}>{m.name}</Text>
          </TouchableOpacity>
        );
      })}
      {models.length === 0 && <EmptyState icon="cpu" title="No models downloaded yet" body="Open Models and download one to start chatting." />}
    </ScrollView>
  );
}

import React from 'react';
import { StyleSheet, ScrollView, Text, TouchableOpacity } from 'react-native';
import { useVoiceProfiles } from '../atlasVoice/profiles';
import { EmptyState } from './EmptyState';
import { ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING } from '../constants';
import { capabilityStatus } from '../platform/capabilities';
import { currentTarget } from '../platform/featureSupport';

const uiStyles = StyleSheet.create({
  scroller: { marginBottom: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: 7, borderRadius: 16, marginRight: SPACING.sm, minHeight: 44, justifyContent: 'center' as const },
  chipLabel: { maxWidth: 220 },
});

const WHITE = ON_COLOR;
const chipText = { fontSize: FONT_SIZE.compact };

/** Horizontal picker of saved voice profiles ('' = the saved app voice). */
export function VoiceProfileChips({ value, onChange, colors }: {
  value: string; onChange: (id: string) => void; colors: any;
}) {
  const profiles = useVoiceProfiles((s) => s.profiles);
  const items = [{ id: '', name: 'App voice' }, ...profiles.map((p) => ({ id: p.id, name: p.name }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={uiStyles.scroller} testID="voice-profile-chips">
      {items.map((p) => {
        // A profile with no id of its own must never match an unset choice (that lit several chips at once).
        const on = p.id ? p.id === value : value === '';
        return (
          <TouchableOpacity
            key={p.id || 'app'}
            onPress={() => onChange(p.id)}
            style={[uiStyles.chip, { backgroundColor: on ? colors.primary : colors.surface }, uiStyles.chipLabel]} accessibilityLabel={p.name}>
            <Text numberOfLines={1} style={[chipText, { color: on ? (colors.onPrimary ?? WHITE) : colors.text }]}>{p.name}</Text>
          </TouchableOpacity>
        );
      })}
      {profiles.length === 0 && capabilityStatus('voice-clone', currentTarget()) !== 'unavailable' && <EmptyState icon="mic" title="No voice profiles yet" body="Add one under Settings, Voice. It then appears here for reading aloud." />}
    </ScrollView>
  );
}

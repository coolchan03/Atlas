import React from 'react';
import { StyleSheet, ScrollView, Text, TouchableOpacity } from 'react-native';
import { useVoiceProfiles } from '../atlasVoice/profiles';
import { EmptyState } from './EmptyState';
import { ON_COLOR } from '../design/hues';
const literalStyles = StyleSheet.create({
  s1: { marginBottom: 4 },
  s2: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, marginRight: 8 },
  s3: { maxWidth: 220 },
});

const WHITE = ON_COLOR;
const chipText = { fontSize: 13 };

/** Horizontal picker of saved voice profiles ('' = the saved app voice). */
export function VoiceProfileChips({ value, onChange, colors }: {
  value: string; onChange: (id: string) => void; colors: any;
}) {
  const profiles = useVoiceProfiles((s) => s.profiles);
  const items = [{ id: '', name: 'App voice' }, ...profiles.map((p) => ({ id: p.id, name: p.name }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={literalStyles.s1} testID="voice-profile-chips">
      {items.map((p) => {
        // A profile with no id of its own must never match an unset choice (that lit several chips at once).
        const on = p.id ? p.id === value : value === '';
        return (
          <TouchableOpacity
            key={p.id || 'app'}
            onPress={() => onChange(p.id)}
            style={[literalStyles.s2, { backgroundColor: on ? colors.primary : colors.surface }, literalStyles.s3]}
          >
            <Text numberOfLines={1} style={[chipText, { color: on ? WHITE : colors.text }]}>{p.name}</Text>
          </TouchableOpacity>
        );
      })}
      {profiles.length === 0 && <EmptyState icon="mic" title="No voice profiles yet" body="Record a voice in Voice lab on the Android app. It then appears here for reading aloud." />}
    </ScrollView>
  );
}

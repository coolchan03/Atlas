/** Pinned to the top of a run: who is working, what they are doing, everyone taking part, and a way to stop it. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';

/** "0:42" or "3:05": how long this run has been on screen. */
function useElapsed(since?: number): string {
  const [start] = useState(() => since ?? Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const seconds = Math.max(0, Math.floor((now - (since ?? start)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const RunningBar: React.FC<{
  title: string; detail?: string; people: { id: string; name: string }[]; activeId?: string; onStop: () => void; testID?: string; since?: number;
}> = ({ title, detail, people, activeId, onStop, testID = 'running-bar', since }) => {
  const elapsed = useElapsed(since);
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.bar} testID={testID} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <ActivityIndicator size="small" color={colors.primary} />
        <View style={styles.grow}>
          <Text style={styles.title} testID={`${testID}-title`}>{title}</Text>
          {!!detail && <Text style={styles.detail} testID={`${testID}-detail`}>{detail}</Text>}
        </View>
        <Text style={styles.detail} testID={`${testID}-elapsed`} accessibilityLiveRegion="none">{elapsed}</Text>
        <TouchableOpacity onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop the run" testID={`${testID}-stop`} style={styles.stop}>
          <Text style={styles.stopText}>Stop</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people}>
        {people.map((p) => {
          const on = p.id === activeId;
          return (
            <View key={p.id} style={[styles.person, on && styles.on]} testID={`${testID}-person-${p.id}`} accessibilityState={{ selected: on }}>
              <Text style={on ? styles.onText : styles.personText}>{p.name}</Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  bar: { borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, gap: SPACING.xs },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  title: { ...TYPOGRAPHY.body, color: colors.text },
  detail: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  stop: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const, paddingHorizontal: SPACING.md, borderWidth: 1, borderColor: colors.primary, borderRadius: 8 },
  stopText: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  people: { gap: SPACING.xs },
  person: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  personText: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  onText: { ...TYPOGRAPHY.meta, color: colors.background },
});

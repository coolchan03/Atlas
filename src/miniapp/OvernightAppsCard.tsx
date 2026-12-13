import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Card } from '../components/Card';
import { openFile } from '../atlasTools/deviceTools';
import { recentResults, useMiniAppResults } from './miniAppResults';

/** The mini-apps built overnight, on the morning briefing screen, each with a button to open its page. Hidden when there are none. */
export const OvernightAppsCard: React.FC = () => {
  const { colors } = useTheme();
  const results = useMiniAppResults((s) => s.results);
  const [note, setNote] = useState<string | null>(null);
  const recent = recentResults(results);
  if (!recent.length) return null;
  const open = (path: string) => { openFile(path).then(setNote, (e: unknown) => setNote(e instanceof Error ? e.message : 'The page did not open.')); };
  return (
    <Card title="Built overnight" subtitle="Mini-apps from your overnight plan" testID="brief-overnight-apps">
      {recent.map((r) => (
        <View key={r.path} style={styles.row}>
          <View style={styles.text}>
            <Text style={[styles.name, { color: colors.text }]}>{r.name}</Text>
            <Text style={[styles.meta, { color: r.passed ? colors.textSecondary : colors.error }]}>
              {r.passed ? 'Passed its checks' : 'Its checks still found problems'}
            </Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open ${r.name}`} onPress={() => open(r.path)}>
            <Text style={[styles.link, { color: colors.primary }]}>Open</Text>
          </TouchableOpacity>
        </View>
      ))}
      {note ? <Text style={[styles.meta, { color: colors.textMuted }]}>{note}</Text> : null}
    </Card>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.xs, gap: SPACING.md },
  text: { flex: 1 },
  name: { ...TYPOGRAPHY.body, fontWeight: '600' },
  meta: { ...TYPOGRAPHY.meta },
  link: { ...TYPOGRAPHY.body, fontWeight: '600' },
});

import React from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { FAMILIES, tally, useAudit } from './audit';

const WEEK = 7 * 24 * 3600 * 1000;
const when = (t: number): string => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

/** What the AI's tools did, by kind, over the last week; a switch for each kind; and the recent calls, newest first. Only names and outcomes are kept, never what was searched or read. */
export const PrivacyScreen: React.FC = () => {
  const { colors } = useTheme();
  const { entries, off, setOff, clear } = useAudit();
  const week = tally(entries, Date.now() - WEEK);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Privacy" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={meta}>Your chats and files stay on this device. Only the tools below can reach outside the model, and only when the AI uses them. Switch a kind off and its tools are refused before they run. This log keeps the tool name, the time and the outcome, never what was searched, read or written.</Text>
        {FAMILIES.map((f) => (
          <Card key={f.id} style={styles.gap} testID={`privacy-${f.id}`}>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text style={text}>{f.label}</Text>
                <Text style={meta}>{f.hint}</Text>
                <Text style={meta} testID={`privacy-count-${f.id}`}>{week[f.id].total} call{week[f.id].total === 1 ? '' : 's'} in the last 7 days{week[f.id].blocked ? `, ${week[f.id].blocked} blocked` : ''}</Text>
              </View>
              <Switch value={!off[f.id]} onValueChange={(on) => setOff(f.id, !on)} accessibilityLabel={`Allow ${f.label} tools`} testID={`privacy-switch-${f.id}`} />
            </View>
          </Card>
        ))}
        <Text style={text}>Recent calls</Text>
        {entries.length === 0 && <Text style={meta} testID="privacy-empty">Nothing yet.</Text>}
        {entries.slice(-40).reverse().map((e, i) => (
          <Text key={`${e.at}-${i}`} style={meta} testID={`privacy-entry-${i}`}>{when(e.at)} · {e.tool} · {FAMILIES.find((f) => f.id === e.family)?.label} · {e.outcome}</Text>
        ))}
        {entries.length > 0 && <Button title="Clear the log" variant="outline" onPress={clear} testID="privacy-clear" />}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  gap: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  grow: { flex: 1 },
});

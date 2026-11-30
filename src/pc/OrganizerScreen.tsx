import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { pcCall } from './client';
import { BY_CHOICES, scanLines } from './organizerView';

const fail = (title: string) => (e: unknown): void => Alert.alert(title, String((e as Error)?.message ?? e));

/** Tidy a folder on this PC: look first, see the plan, agree in the Windows question that shows every move, and undo any time. */
export const OrganizerScreen: React.FC = () => {
  const { colors } = useTheme();
  const [folder, setFolder] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [plan, setPlan] = useState<{ id: string; moves: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const text = { color: colors.text, ...TYPOGRAPHY.body };

  const run = (work: () => Promise<void>): void => { setBusy(true); work().catch(fail('That did not work')).finally(() => setBusy(false)); };
  const scan = (): void => run(async () => { setPlan(null); setLines(scanLines((await pcCall('files.scan', { path: folder.trim() })) as never)); });
  const makePlan = (by: string): void => run(async () => {
    const r = (await pcCall('files.plan', { path: folder.trim(), by })) as { planId: string | null; moves: number; preview?: string; note?: string };
    setPlan(r.planId ? { id: r.planId, moves: r.moves } : null);
    setLines((r.preview ?? r.note ?? '').split('\n'));
  });
  const apply = (): void => { if (plan) run(async () => { const r = (await pcCall('files.organize', { planId: plan.id })) as { moved: number; skippedCount: number }; setPlan(null); setLines([`Moved ${r.moved} file${r.moved === 1 ? '' : 's'}.${r.skippedCount ? ` ${r.skippedCount} could not be moved.` : ''} You can undo it below.`]); }); };
  const undo = (): void => run(async () => { const r = (await pcCall('files.undo', {})) as { restored: number; couldNotRestoreCount: number }; setPlan(null); setLines([`Put back ${r.restored} file${r.restored === 1 ? '' : 's'}.${r.couldNotRestoreCount ? ` ${r.couldNotRestoreCount} could not be put back (the original place was taken or the file changed).` : ''}`]); });

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Organize files" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Turn on "Let the AI control this PC" in the Control menu first. Atlas looks at one folder, shows a plan, and Windows asks you with every move listed. Files are only moved into sub-folders of that folder. Nothing is deleted or overwritten, and the last tidy can be undone.</Text>
        <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={folder} onChangeText={setFolder} placeholder="C:\Users\you\Downloads" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} testID="org-folder" />
        <Button title="Look at this folder" variant="outline" disabled={busy || !folder.trim()} onPress={scan} testID="org-scan" />
        <Text style={text}>Make a plan</Text>
        {BY_CHOICES.map((c) => (
          <Card key={c.id}>
            <Button title={c.label} variant="outline" size="small" disabled={busy || !folder.trim()} onPress={() => makePlan(c.id)} testID={`org-plan-${c.id}`} />
            <Text style={meta}>{c.hint}</Text>
          </Card>
        ))}
        {lines.length > 0 && <Card testID="org-result">{lines.map((l, i) => <Text key={`${i}-${l}`} style={meta}>{l}</Text>)}</Card>}
        {plan && <Button title={`Move ${plan.moves} file${plan.moves === 1 ? '' : 's'} (Windows will ask)`} disabled={busy} onPress={apply} testID="org-apply" />}
        <Button title="Undo the last tidy" variant="ghost" disabled={busy} onPress={undo} testID="org-undo" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, ...TYPOGRAPHY.body },
});

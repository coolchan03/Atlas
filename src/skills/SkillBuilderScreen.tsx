import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { parseDraft, splitExamples } from './builder';
import { draftSkill, tryExample } from './buildService';
import { useSkills } from './skillsStore';

/** Describe a skill in plain words, let the AI write it, try it on examples, edit it, then add it. */
export const SkillBuilderScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { skills, add } = useSkills();
  const [wish, setWish] = useState('');
  const [text, setText] = useState('');
  const [examples, setExamples] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [trials, setTrials] = useState<Array<{ example: string; output: string }>>([]);
  const draft = text ? parseDraft(text) : null;
  const skill = draft && 'skill' in draft ? draft.skill : null;
  const body = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };

  const write = (): void => {
    setBusy('Writing the skill...'); setError(''); setTrials([]);
    draftSkill(wish).then((r) => { if ('error' in r) setError(r.error); else setText(r.text); }).catch((e) => setError(String(e?.message ?? e))).finally(() => setBusy(''));
  };
  const test = async (): Promise<void> => {
    if (!skill) return;
    setError(''); setTrials([]);
    const list = splitExamples(examples);
    if (!list.length) { setError('Type one or more example requests first.'); return; }
    try {
      const out: Array<{ example: string; output: string }> = [];
      for (const [i, example] of list.entries()) { setBusy(`Trying example ${i + 1} of ${list.length}...`); out.push({ example, output: await tryExample(skill, example) }); setTrials([...out]); }
    } catch (e) { setError(String((e as Error)?.message ?? e)); } finally { setBusy(''); }
  };
  const save = (): void => { if (skill) { add(skill); navigation.goBack(); } };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Build a skill" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Say what you want Atlas to do, in your own words. The AI writes the skill, you try it on examples, change anything you like, and add it. Everything runs on this device.</Text>
        <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={wish} onChangeText={setWish} multiline placeholder="For example: turn my rough meeting notes into a short update for my manager" placeholderTextColor={colors.textMuted} testID="builder-wish" />
        <Button title={text ? 'Write it again' : 'Write the skill'} disabled={!!busy || wish.trim().length < 8} onPress={write} testID="builder-write" />
        {!!busy && <View style={styles.row}><ActivityIndicator color={colors.primary} /><Text style={meta} testID="builder-busy">{busy}</Text></View>}
        {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="builder-error">{error}</Text>}
        {!!text && (
          <Card title="The skill (you can edit it)" testID="builder-draft">
            <TextInput style={[styles.input, styles.tall, { color: colors.text, borderColor: colors.border }]} value={text} onChangeText={setText} multiline autoCapitalize="none" testID="builder-text" />
            {draft && 'error' in draft && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="builder-invalid">{draft.error}</Text>}
            {skill && <Text style={meta} testID="builder-ready">Use it with /{skill.name}. {skills.some((s) => s.name === skill.name) ? 'This replaces the skill you already have with that name.' : ''}</Text>}
          </Card>
        )}
        {!!skill && (
          <Card title="Try it" subtitle="One request per line, or separate them with a blank line. The same instructions the chat would use are given to the model." testID="builder-try">
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={examples} onChangeText={setExamples} multiline placeholder="Paste a real example of what you would ask" placeholderTextColor={colors.textMuted} testID="builder-examples" />
            <Button title="Test on my examples" variant="outline" disabled={!!busy} onPress={() => { void test(); }} testID="builder-test" />
            {trials.map((t) => (
              <View key={t.example} style={styles.trial} testID="builder-trial">
                <Text style={meta}>You: {t.example}</Text>
                <Text style={body}>{t.output || '(no answer)'}</Text>
              </View>
            ))}
          </Card>
        )}
        {!!skill && <Button title="Add this skill" onPress={save} testID="builder-add" />}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, minHeight: 80, textAlignVertical: 'top', ...TYPOGRAPHY.body },
  tall: { minHeight: 200 },
  trial: { gap: SPACING.xs, paddingTop: SPACING.sm },
});

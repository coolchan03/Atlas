import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNearbyNavigation, useNearbyRouteParams } from '../connect/navigationContexts';
import { startChatWith } from '../connect/startChat';
import { checkCoverage, keyPoints, type PointCheck } from './coverage';
import { LISTENERS, notesOnTopic, tutorNote, type Listener } from './feedback';
import { TeachSource } from './TeachSource';

type Params = { title?: string; source?: string } | undefined;

/** A point covered in an earlier round stays covered when the person answers the follow-up question. */
const keepCovered = (earlier: PointCheck[] | null, now: PointCheck[]): PointCheck[] =>
  now.map((c, i) => (earlier?.[i]?.point === c.point && earlier[i].covered ? earlier[i] : c));

/**
 * Explain what you are learning in your own words and see which of its key points you covered. The source can be typed,
 * pasted, uploaded, taken from a lesson or written for a topic. The matching is done by code; the AI asks the next question.
 */
export const TeachBackScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(760);
  const navigation = useNearbyNavigation();
  const params = useNearbyRouteParams<Params>();
  const [title, setTitle] = React.useState(params?.title ?? '');
  const [source, setSource] = React.useState(params?.source ?? '');
  const [explanation, setExplanation] = React.useState('');
  const [answer, setAnswer] = React.useState('');
  const [listener, setListener] = React.useState<Listener>('friend');
  const [checks, setChecks] = React.useState<PointCheck[] | null>(null);
  const [rounds, setRounds] = React.useState<number[]>([]);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');

  const newSource = (text: string, name?: string) => { setSource(text); setTitle(name ?? ''); setChecks(null); setRounds([]); setNote(''); };
  const run = async (said: string) => {
    setBusy(true); setError(''); setNote('');
    try {
      const points = keyPoints(source);
      if (points.length < 2) throw new Error('The source is too short to find key points in. Add a few paragraphs.');
      const result = keepCovered(checks, await checkCoverage(points, said));
      setChecks(result);
      setRounds((r) => [...r, result.filter((c) => c.covered).length]);
      setExplanation(said);
      setAnswer('');
      setNote(await tutorNote(result, listener));
    } catch (e) { setError(String((e as Error)?.message || e).slice(0, 200)); }
    setBusy(false);
  };
  const got = checks?.filter((c) => c.covered).length ?? 0;
  const talkItOver = () => {
    const missed = (checks ?? []).filter((c) => !c.covered).map((c) => `- ${c.point}`).join('\n');
    const about = title || 'this';
    const starter = missed
      ? `I am learning ${about}. When I explained it I missed these points:\n${missed}\nExplain each one with a simple example, then quiz me.`
      : `I am learning ${about} and covered every key point. Ask me harder questions that make me apply it.`;
    startChatWith(navigation!, { starter, tools: [] });
  };
  const input = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }];

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Teach it back" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>Explaining a topic is the best way to find what you do not know yet. Add what you are learning from, then explain it without looking.</Text>
        <TeachSource source={source} onSource={newSource} onChange={setSource} writeNotes={notesOnTopic} />
        <View style={styles.chips}>
          <Text style={[styles.meta, { color: colors.textMuted }]}>Explain it to</Text>
          {LISTENERS.map((l) => (
            <TouchableOpacity key={l.id} onPress={() => setListener(l.id)} testID={`teachback-listener-${l.id}`} accessibilityRole="radio" accessibilityState={{ selected: l.id === listener }}
              style={[styles.chip, { borderColor: l.id === listener ? colors.primary : colors.border }]}>
              <Text style={[styles.meta, { color: colors.text }]}>{l.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput value={explanation} onChangeText={setExplanation} multiline testID="teachback-explain" placeholder="Now explain it in your own words" placeholderTextColor={colors.textMuted} style={input} />
        <Button title={busy ? 'Checking…' : 'Check my explanation'} onPress={() => { void run(explanation); }} disabled={busy || source.trim().length < 80 || explanation.trim().length < 10} testID="teachback-check" />
        {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="teachback-error">{error}</Text>}
        {checks && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.meta }} testID="teachback-score">{`YOU COVERED ${got} OF ${checks.length} KEY POINTS`}</Text>
            {rounds.length > 1 && <Text style={[styles.meta, { color: colors.textMuted }]} testID="teachback-rounds">{`By round: ${rounds.join(', ')}`}</Text>}
            {checks.map((c, i) => (
              <View key={i} style={styles.point} testID={`teachback-point-${i}-${c.covered ? 'covered' : 'missed'}`}>
                <Icon name={c.covered ? 'check' : 'x'} size={16} color={c.covered ? colors.primary : colors.error} />
                <Text style={[styles.pointText, { color: colors.text, ...TYPOGRAPHY.bodySmall }]}>{c.point}</Text>
              </View>
            ))}
            {!!note && <Text style={{ color: colors.text, ...TYPOGRAPHY.body }} testID="teachback-note">{note}</Text>}
            {got < checks.length && (
              <>
                <TextInput value={answer} onChangeText={setAnswer} multiline testID="teachback-answer" placeholder="Answer the question, or add what you left out" placeholderTextColor={colors.textMuted} style={input} />
                <Button title="Check my answer" variant="outline" disabled={busy || answer.trim().length < 10} onPress={() => { void run(`${explanation}\n${answer}`); }} testID="teachback-check-answer" />
              </>
            )}
            {!!navigation && <Button title="Talk it over in a chat" variant="ghost" onPress={talkItOver} testID="teachback-chat" />}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md, minHeight: 100, textAlignVertical: 'top' },
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.sm },
  point: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'flex-start' },
  pointText: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  meta: { ...TYPOGRAPHY.meta },
});

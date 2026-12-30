import { logIgnored } from '../utils/logIgnored';
import { useAnswerStrictness } from '../study/answerStrictnessStore';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { MarkdownText } from '../components/MarkdownText';
import { Choice, GOOD } from '../components/games/kit';
import { editDistance, shuffle } from '../study/games/logic';
import { gradeAnswer } from './service';
import { starsForShare, type SquareContent } from './formats';
import { Answer } from '../components/ExerciseAnswer';
import { PeriodicView } from './PeriodicView';
import { LessonText, ReadingControls, ReadingScope } from './LessonReading';
import { tint } from './tint';
import { check, useExerciseStore, type Verdict } from '../study/exercises';
import { JournalEntryEditor, newJournalRows } from './JournalEntryEditor';
import { isJournalTask, journalToText, type JournalRow } from './journal';
import { stepFeedback } from './tryStep';
import { ProjectLearningGame } from '../components/ProjectLearningGame';
import { ProjectGame } from '../components/games/ProjectGame';
import { GameFinishContext } from '../components/games/kit';
import { buildCrossword, buildWordSearch } from '../study/learningGames';
import { buildPairs } from '../study/games/logic';
import type { StudyResult } from '../study/store';
import { parseTypedNumber } from './typedNumber';
import { definedTermsIn, type TermEntry } from './termIndex';
import { alsoIn } from './bookLinks';
import { bookLabel } from './chapters';
import { HUE } from '../design/hues';
import { FONT_SIZE } from '../constants';

type Of<K extends SquareContent['kind']> = Extract<SquareContent, { kind: K }>;
interface ViewProps<K extends SquareContent['kind']> { content: Of<K>; onDone: (stars: 1 | 2 | 3, missed?: number[]) => void }

function useText() {
  const { colors } = useTheme();
  return {
    colors,
    body: { color: colors.text, fontSize: FONT_SIZE.subtitle, lineHeight: 24 },
    meta: { color: colors.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 20 },
    head: { color: colors.text, fontSize: FONT_SIZE.title, marginTop: 8 },
    card: { borderColor: colors.border, backgroundColor: colors.surface },
  };
}

function LessonView({ content, onDone }: ViewProps<'lesson'>) {
  const t = useText();
  const { colors } = t;
  /** A block title with its icon, so the end of a lesson (mistakes, key points) reads as parts and not as more text. */
  const blockTitle = (icon: string, label: string, color: string) => (
    <View style={styles.titleRow}><Icon name={icon} size={16} color={color} /><Text style={t.head}>{label}</Text></View>
  );
  /** A box with a coloured bar and a faint tint of the same colour: each kind of block has its own, so the parts can be told apart at a glance. */
  const kind = (color: string) => [styles.box, styles.kind, { borderColor: colors.border, borderLeftColor: color, backgroundColor: tint(color, 0.07) }];
  const total = content.sections.length;
  return (
    <ReadingScope>
      <View style={styles.gap} testID="square-lesson">
        <ReadingControls />
        {content.sections.map((s, i) => (
          <View key={i} style={[styles.gap, styles.section]}>
            <View style={[styles.sectionHead, { borderLeftColor: colors.primary }]}>
              {total > 1 && <Text style={t.meta} testID={`lesson-step-${i + 1}`}>{`${i + 1} of ${total}`}</Text>}
              {!!s.heading && <Text style={t.head}>{s.heading}</Text>}
            </View>
            <LessonText text={s.text} />
            {!!s.example && (
              <View style={[styles.example, styles.kind, { borderColor: colors.border, borderLeftColor: colors.primaryLight, backgroundColor: tint(colors.primaryLight, 0.08) }]}>
                <Text style={[t.meta, styles.exampleLabel]}>EXAMPLE</Text>
                <LessonText text={s.example} />
              </View>
            )}
          </View>
        ))}
        {!!content.commonMistakes?.length && (
          <View style={kind(colors.error)} testID="lesson-mistakes">
            {blockTitle('alert-triangle', 'Common mistakes', colors.error)}
            <MarkdownText accentTerms>{content.commonMistakes.map((k) => `- ${k}`).join('\n')}</MarkdownText>
          </View>
        )}
        {!!content.quickCheck && <QuickCheck q={content.quickCheck.q} a={content.quickCheck.a} />}
        {!!content.keyPoints.length && (
          <View style={kind(colors.success)}>
            {blockTitle('check-circle', 'Key points', colors.success)}
            <MarkdownText accentTerms>{content.keyPoints.map((k) => `- ${k}`).join('\n')}</MarkdownText>
          </View>
        )}
        <Button title="Got it" onPress={() => onDone(3)} testID="lesson-done" />
      </View>
    </ReadingScope>
  );
}

function QuizView({ content, onDone, terms = [] }: ViewProps<'quiz'> & { terms?: Array<TermEntry & { doc: string }> }) {
  const t = useText();
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [missed, setMissed] = useState<number[]>([]);
  const q = content.questions[i];
  const last = i === content.questions.length - 1;
  const pick = (n: number) => { if (picked !== null) return; setPicked(n); if (n === q.answer) setRight((r) => r + 1); else setMissed((m) => [...m, i]); };
  return (
    <View style={styles.gap} testID="square-quiz">
      {!!content.passage && <View style={[styles.box, t.card]} testID="quiz-passage"><MarkdownText>{content.passage}</MarkdownText></View>}
      <Text style={t.meta}>Question {i + 1} of {content.questions.length}</Text>
      <MarkdownText>{q.q}</MarkdownText>
      {definedTermsIn(q.q, terms).map((e) => (
        <React.Fragment key={`${e.doc}:${e.term}`}>
          <Text style={t.meta} testID="quiz-pages">{`${e.term} is in ${bookLabel(e.doc)} on p. ${e.pages.join(', p. ')}`}</Text>
          {alsoIn(e.doc, e.term, terms).map((d) => <Text key={d} style={t.meta} testID="quiz-also-in">{`also in ${bookLabel(d)}`}</Text>)}
        </React.Fragment>
      ))}
      {q.options.map((o, n) => (
        <Choice key={n} label={o} disabled={picked !== null} onPress={() => pick(n)}
          state={picked === null ? null : n === q.answer ? 'right' : n === picked ? 'wrong' : null} />
      ))}
      {picked !== null && (
        <>
          {!!q.why && <Text style={t.meta} testID="quiz-why">{q.why}</Text>}
          {!!q.check && <Text style={t.meta} testID="quiz-check">{q.check}</Text>}
          <Button title={last ? 'Finish' : 'Next'} testID="quiz-next"
            onPress={() => { if (last) onDone(starsForShare(right / content.questions.length), missed); else { setI(i + 1); setPicked(null); } }} />
        </>
      )}
    </View>
  );
}

function CardsView({ content, onDone }: ViewProps<'cards'>) {
  const t = useText();
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const card = content.cards[i];
  const next = (knew: boolean) => {
    const k = known + (knew ? 1 : 0);
    if (i === content.cards.length - 1) { onDone(starsForShare(k / content.cards.length)); return; }
    setKnown(k); setI(i + 1); setFlipped(false);
  };
  return (
    <View style={styles.gap} testID="square-cards">
      <Text style={t.meta}>Card {i + 1} of {content.cards.length}</Text>
      <TouchableOpacity onPress={() => setFlipped(!flipped)} style={[styles.flash, t.card]} testID="card-flip" accessibilityLabel={flipped ? 'Show the front' : 'Show the answer'}>
        <Text style={[t.body, styles.center]}>{flipped ? card.back : card.front}</Text>
        <Text style={t.meta}>{flipped ? 'Answer' : 'Tap to see the answer'}</Text>
      </TouchableOpacity>
      {flipped && (
        <View style={styles.row}>
          <View style={styles.flex}><Button title="Again" variant="outline" onPress={() => next(false)} testID="card-again" /></View>
          <View style={styles.flex}><Button title="Knew it" onPress={() => next(true)} testID="card-knew" /></View>
        </View>
      )}
    </View>
  );
}

function MatchView({ content, onDone }: ViewProps<'match'>) {
  const t = useText();
  const rights = useMemo(() => shuffle(content.pairs.map((_, n) => n), 7), [content]);
  const [left, setLeft] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [wrong, setWrong] = useState(0);
  const tapRight = (n: number) => {
    if (left === null || done.includes(n)) return;
    if (n === left) {
      const all = [...done, n];
      setDone(all); setLeft(null);
      if (all.length === content.pairs.length) onDone(starsForShare(content.pairs.length / (content.pairs.length + wrong)));
    } else { setWrong(wrong + 1); setLeft(null); }
  };
  return (
    <View style={styles.gap} testID="square-match">
      <Text style={t.meta}>Tap a term, then what goes with it.</Text>
      <View style={styles.row}>
        <View style={[styles.flex, styles.gap]}>
          {content.pairs.map((p, n) => (
            <Choice key={n} label={p.left} disabled={done.includes(n)} onPress={() => setLeft(n)}
              state={done.includes(n) ? 'right' : left === n ? 'picked' : null} />
          ))}
        </View>
        <View style={[styles.flex, styles.gap]}>
          {rights.map((n) => (
            <Choice key={n} label={content.pairs[n].right} disabled={done.includes(n)} onPress={() => tapRight(n)} state={done.includes(n) ? 'right' : null} />
          ))}
        </View>
      </View>
      <Text style={t.meta} testID="match-mistakes">{wrong ? `${wrong} not quite` : ' '}</Text>
    </View>
  );
}

function OrderView({ content, onDone }: ViewProps<'order'>) {
  const t = useText();
  const shown = useMemo(() => shuffle(content.steps.map((_, n) => n), 11), [content]);
  const [chosen, setChosen] = useState<number[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [checked, setChecked] = useState<'right' | 'wrong' | null>(null);
  const checkAnswer = () => {
    const ok = chosen.every((n, i) => n === i);
    setChecked(ok ? 'right' : 'wrong');
    if (!ok) setMistakes(mistakes + 1);
  };
  return (
    <View style={styles.gap} testID="square-order">
      <Text style={t.body}>{content.prompt}</Text>
      <Text style={t.meta}>Tap the steps in the right order.</Text>
      {chosen.map((n, i) => (
        <TouchableOpacity key={n} onPress={() => { if (checked !== 'right') { setChosen(chosen.filter((x) => x !== n)); setChecked(null); } }}
          style={[styles.step, t.card, checked === 'right' && { borderColor: GOOD }]} testID={`order-chosen-${i}`}>
          <Text style={t.body}>{i + 1}. {content.steps[n]}</Text>
        </TouchableOpacity>
      ))}
      {chosen.length < content.steps.length && shown.filter((n) => !chosen.includes(n)).map((n) => (
        <TouchableOpacity key={n} onPress={() => { setChosen([...chosen, n]); setChecked(null); }} style={[styles.step, t.card]} testID={`order-option-${n}`}>
          <Text style={t.body}>{content.steps[n]}</Text>
        </TouchableOpacity>
      ))}
      {checked === 'wrong' && <Text style={{ color: t.colors.error }} testID="order-wrong">Not the right order yet. Tap a step to take it back.</Text>}
      {checked === 'right'
        ? <Button title="Done" onPress={() => onDone(starsForShare(1 / (1 + mistakes)))} testID="order-done" />
        : <Button title="Check" disabled={chosen.length < content.steps.length} onPress={checkAnswer} testID="order-check" />}
    </View>
  );
}

function PracticeView({ content, onDone }: ViewProps<'practice'>) {
  const t = useText();
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ score: number; feedback: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [hint, setHint] = useState(false);
  // A journal entry is filled in as a table (account, debit, credit) rather than written out as a sentence.
  const journal = !content.code && isJournalTask(content.task, content.model);
  const [rows, setRows] = useState<JournalRow[]>(newJournalRows);
  const given = journal ? journalToText(rows) : answer;
  const checkAnswer = async () => {
    setBusy(true); setError(null);
    try { setResult(await gradeAnswer({ task: content.task, model: content.model, rubric: content.rubric, answer: given })); } catch (e: any) { setError(String(e?.message || e)); }
    setBusy(false);
  };
  const finished = !!result || skipped;
  return (
    <ScrollView contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled" testID="square-practice">
      <Text style={t.body}>{content.task}</Text>
      {!!content.hint && (hint ? <Text style={t.meta}>Hint: {content.hint}</Text> : <TouchableOpacity onPress={() => setHint(true)} testID="practice-hint"><Text style={{ color: t.colors.primary }}>Show a hint</Text></TouchableOpacity>)}
      {journal
        ? <JournalEntryEditor rows={rows} onChange={setRows} texts={[content.task, content.model]} editable={!finished} />
        : <TextInput value={answer} onChangeText={setAnswer} multiline editable={!finished} placeholder="Your answer" placeholderTextColor={t.colors.textMuted}
          style={[styles.input, content.code && styles.code, { color: t.colors.text, borderColor: t.colors.border }]} testID="practice-input" autoCapitalize="none" autoCorrect={!content.code} />}
      {busy && <ActivityIndicator color={t.colors.primary} />}
      {!!error && <Text style={{ color: t.colors.error }} testID="practice-error">{error}</Text>}
      {!finished && (
        <>
          <Button title="Check my answer" disabled={!given.trim() || busy} onPress={checkAnswer} testID="practice-check" />
          <TouchableOpacity onPress={() => setSkipped(true)} testID="practice-skip"><Text style={t.meta}>Show a good answer instead</Text></TouchableOpacity>
        </>
      )}
      {!!result && <View style={[styles.box, t.card]}><Text style={t.head}>{result.score}/100</Text><Text style={t.body} testID="practice-feedback">{result.feedback}</Text></View>}
      {finished && (
        <>
          <View style={[styles.box, t.card]}><Text style={t.head}>A good answer</Text><Text style={t.body}>{content.model || 'See the task above.'}</Text></View>
          <Button title="Finish" onPress={() => onDone(result ? starsForShare(result.score / 100) : 1)} testID="practice-done" />
        </>
      )}
    </ScrollView>
  );
}

/** A problem with a number for an answer: type it, see if it is within the tolerance, then read the working. */
function NumericView({ content, onDone }: ViewProps<'numeric'>) {
  const t = useText();
  const [typed, setTyped] = useState('');
  const [tries, setTries] = useState(0);
  const [result, setResult] = useState<'right' | 'wrong' | 'invalid' | null>(null);
  const [shown, setShown] = useState(false);
  const checkAnswer = () => {
    const value = parseTypedNumber(typed, content.unit);
    // Text that is not a number is not an answer: it is not marked wrong, does not use up a try, and never counts as 0.
    if (value === null) { setResult('invalid'); return; }
    const ok = Math.abs(value - content.answer) <= Math.max(content.tolerance, 1e-9);
    setTries(tries + 1);
    setResult(ok ? 'right' : 'wrong');
    if (ok) setShown(true);
  };
  return (
    <ScrollView contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled" testID="square-numeric">
      <Text style={t.body}>{content.task}</Text>
      <View style={styles.row}>
        <TextInput value={typed} onChangeText={(v) => { setTyped(v); setResult(null); }} keyboardType="numbers-and-punctuation" editable={result !== 'right'} placeholder="Your answer"
          placeholderTextColor={t.colors.textMuted} style={[styles.numberInput, styles.flex, { color: t.colors.text, borderColor: t.colors.border }]} testID="numeric-input" />
        {!!content.unit && <Text style={t.body}>{content.unit}</Text>}
      </View>
      {result === 'invalid' && <Text style={{ color: t.colors.error }} testID="numeric-invalid">That is not a number. Type digits only, for example 1250.50, -3 or 1.2e-3.</Text>}
      {result === 'wrong' && <Text style={{ color: t.colors.error }} testID="numeric-wrong">Not quite. Check the working and try again{tries >= 2 ? ', or look at the working below' : ''}.</Text>}
      {result === 'right' && <Text style={{ color: t.colors.primary }} testID="numeric-right">Correct: {content.answer} {content.unit}{content.checked ? ' (checked with the calculator)' : ''}</Text>}
      {result !== 'right' && <Button title="Check" disabled={!typed.trim()} onPress={checkAnswer} testID="numeric-check" />}
      {result !== 'right' && !shown && <TouchableOpacity onPress={() => setShown(true)} testID="numeric-show"><Text style={t.meta}>Show the working</Text></TouchableOpacity>}
      {shown && (
        <View style={[styles.box, t.card]} testID="numeric-working">
          <Text style={t.head}>Working</Text>
          {content.working.map((w, i) => <Text key={i} style={t.body}>{i + 1}. {w}</Text>)}
          {result !== 'right' && <Text style={t.body}>Answer: {content.answer} {content.unit}</Text>}
        </View>
      )}
      {(result === 'right' || shown) && <Button title="Finish" onPress={() => onDone(result === 'right' ? starsForShare(1 / tries) : 1)} testID="numeric-done" />}
    </ScrollView>
  );
}

/**
 * One problem solved a step at a time. Before each step is shown the learner writes what they think it is (or says they are not sure),
 * then sees the step with its reason and whether they had the main idea: it is a try-it-yourself, not a click-through.
 */
function WorkedView({ content, onDone }: ViewProps<'worked'>) {
  const t = useText();
  const [shown, setShown] = useState(0);
  const [attempts, setAttempts] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const all = shown >= content.steps.length;
  const reveal = (attempt: string) => { setAttempts([...attempts, attempt]); setDraft(''); setShown(shown + 1); };
  const tried = content.steps.slice(0, shown).filter((x, i) => stepFeedback(attempts[i] ?? '', `${x.step} ${x.why ?? ''}`) === 'close').length;
  return (
    <ScrollView contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled" testID="square-worked">
      <Text style={t.head}>{content.problem}</Text>
      {content.steps.slice(0, shown).map((x, i) => {
        const feedback = stepFeedback(attempts[i] ?? '', `${x.step} ${x.why ?? ''}`);
        return (
          <View key={i} style={[styles.box, t.card]}>
            <Text style={t.body}>{i + 1}. {x.step}</Text>
            {!!x.why && <Text style={t.meta}>Why: {x.why}</Text>}
            {feedback !== 'skipped' && (
              <Text style={[t.meta, feedback === 'close' && { color: t.colors.primary }]} testID={`worked-feedback-${i}`}>
                {feedback === 'close' ? 'You had the main idea: ' : 'Compare with what you wrote: '}{attempts[i]}
              </Text>
            )}
          </View>
        );
      })}
      {!all && (
        <View style={[styles.box, t.card]} testID="worked-try">
          <Text style={t.head}>Your turn: step {shown + 1} of {content.steps.length}</Text>
          <Text style={t.meta}>{shown === 0 ? 'Look at the problem above. What is the first thing to do, and why?' : 'Using the steps so far, what comes next, and why?'}</Text>
          <TextInput value={draft} onChangeText={setDraft} multiline placeholder="Write the step in your own words" placeholderTextColor={t.colors.textMuted}
            style={[styles.input, styles.shortInput, { color: t.colors.text, borderColor: t.colors.border }]} testID="worked-input" />
          <Button title="Check my step" disabled={draft.trim().length < 3} onPress={() => reveal(draft.trim())} testID="worked-check" />
          <TouchableOpacity onPress={() => reveal('')} testID="worked-next"><Text style={{ color: t.colors.primary }}>I am not sure: show me the step</Text></TouchableOpacity>
        </View>
      )}
      {all && !!content.takeaway && <Text style={t.body} testID="worked-takeaway">Remember: {content.takeaway}</Text>}
      {all && <Text style={t.meta} testID="worked-score">You had the main idea on {tried} of {content.steps.length} steps.</Text>}
      {all && <Button title="Got it" onPress={() => onDone(starsForShare(0.65 + 0.35 * (tried / Math.max(1, content.steps.length))))} testID="worked-done" />}
    </ScrollView>
  );
}

/** A reference table, drawn like a chat table so it can be copied the same way. */
function TableView({ content, onDone }: ViewProps<'table'>) {
  const t = useText();
  return (
    <View style={styles.gap} testID="square-table">
      {!!content.title && <Text style={t.head}>{content.title}</Text>}
      <MarkdownText>{content.markdown}</MarkdownText>
      <Button title="Got it" onPress={() => onDone(3)} testID="table-done" />
    </View>
  );
}

/** Test yourself: think of the answer, then reveal it. */
function QuickCheck({ q, a }: { q: string; a: string }) {
  const t = useText();
  const [shown, setShown] = useState(false);
  return (
    <View style={[styles.box, t.card]} testID="lesson-quickcheck">
      <Text style={t.head}>Test yourself</Text>
      <Text style={t.body}>{q}</Text>
      {shown ? <Text style={t.body} testID="quickcheck-answer">{a}</Text>
        : <TouchableOpacity onPress={() => setShown(true)} testID="quickcheck-show"><Text style={{ color: t.colors.primary }}>Show the answer</Text></TouchableOpacity>}
    </View>
  );
}

/** Lower case, no punctuation, one space between words: how typed answers are compared. */
const normalizeAnswer = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0400-\u04ff\u4e00-\u9fff\u3040-\u30ff ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** True when a typed answer is the answer (or an accepted alternative): same words, ignoring case, accents and punctuation, one slip allowed in longer answers. */
export function answersMatch(typed: string, answer: string, alternatives: string[] = []): boolean {
  const t = normalizeAnswer(typed);
  if (!t) return false;
  return [answer, ...alternatives].some((a) => {
    const n = normalizeAnswer(a);
    if (t === n) return true;
    return n.length >= 8 && Math.abs(t.length - n.length) <= 1 && editDistance(t, n) <= 1;
  });
}

/** Type the answer (or the corrected text) for each item, one at a time. */
function TypedView({ content, onDone }: ViewProps<'typed'>) {
  const t = useText();
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState('');
  const [state, setState] = useState<'asking' | 'right' | 'wrong'>('asking');
  const [right, setRight] = useState(0);
  const item = content.items[i];
  const last = i === content.items.length - 1;
  const checkAnswer = () => {
    const ok = answersMatch(typed, item.answer, item.alternatives);
    setState(ok ? 'right' : 'wrong');
    if (ok) setRight(right + 1);
  };
  const next = () => {
    if (last) { onDone(starsForShare(right / content.items.length)); return; }
    setI(i + 1); setTyped(''); setState('asking');
  };
  return (
    <View style={styles.gap} testID="square-typed">
      <Text style={t.meta}>{i + 1} of {content.items.length} · {content.mode === 'fix' ? 'Correct it' : 'Type the answer'}</Text>
      <MarkdownText>{item.prompt}</MarkdownText>
      <TextInput value={typed} onChangeText={setTyped} editable={state === 'asking'} multiline={content.mode === 'fix'} autoCapitalize="none" autoCorrect={false}
        placeholder="Your answer" placeholderTextColor={t.colors.textMuted} style={[styles.numberInput, { color: t.colors.text, borderColor: t.colors.border }]} testID="typed-input" />
      {state === 'asking' && <Button title="Check" disabled={!typed.trim()} onPress={checkAnswer} testID="typed-check" />}
      {state === 'right' && <Text style={{ color: t.colors.primary }} testID="typed-right">Right.</Text>}
      {state === 'wrong' && <Text style={{ color: t.colors.error }} testID="typed-wrong">Not quite. The answer: {item.answer}</Text>}
      {state !== 'asking' && !!item.why && <Text style={t.meta}>{item.why}</Text>}
      {state !== 'asking' && <Button title={last ? 'Finish' : 'Next'} onPress={next} testID="typed-next" />}
    </View>
  );
}

/** A table with blank cells: type into each, then check them all. */
function TableFillView({ content, onDone }: ViewProps<'tablefill'>) {
  const t = useText();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const blanks = content.rows.flatMap((r, ri) => r.map((c, ci) => (c === null ? `${ri}:${ci}` : null))).filter((x): x is string => !!x);
  const correct = (cell: string) => { const [ri, ci] = cell.split(':').map(Number); return answersMatch(typed[cell] ?? '', content.answers[ri][ci]); };
  const rightCount = blanks.filter(correct).length;
  return (
    <ScrollView contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled" testID="square-tablefill">
      {!!content.title && <Text style={t.head}>{content.title}</Text>}
      <View style={[styles.box, t.card]}>
        <View style={styles.tableRow}>{content.columns.map((c) => <Text key={c} style={[t.meta, styles.cell, styles.headCell]}>{c}</Text>)}</View>
        {content.rows.map((row, ri) => (
          <View key={ri} style={styles.tableRow}>
            {row.map((c, ci) => {
              const cell = `${ri}:${ci}`;
              if (c !== null) return <Text key={ci} style={[t.body, styles.cell]}>{c}</Text>;
              const bad = checked && !correct(cell);
              return (
                <TextInput accessibilityLabel={`Blank in row ${ri + 1}, ${content.columns[ci]}`} key={ci} value={typed[cell] ?? ''} onChangeText={(v) => { setTyped({ ...typed, [cell]: v }); setChecked(false); }} autoCapitalize="none" autoCorrect={false}
                  style={[styles.cell, styles.blank, { color: t.colors.text, borderColor: bad ? t.colors.error : checked ? HUE.green600 : t.colors.border }]} testID={`tablefill-${ri}-${ci}`} />
              );
            })}
          </View>
        ))}
      </View>
      {checked && <Text style={t.body} testID="tablefill-score">{rightCount} of {blanks.length} right</Text>}
      {checked && rightCount < blanks.length && (
        <View style={[styles.box, t.card]}>
          <Text style={t.head}>The full table</Text>
          {content.answers.map((r, ri) => <Text key={ri} style={t.body}>{r.join('  |  ')}</Text>)}
          {!!content.why && <Text style={t.meta}>{content.why}</Text>}
        </View>
      )}
      {!checked
        ? <Button title="Check" onPress={() => setChecked(true)} testID="tablefill-check" />
        : <Button title="Finish" onPress={() => onDone(starsForShare(rightCount / blanks.length))} testID="tablefill-done" />}
    </ScrollView>
  );
}

/** Sort items into groups: tap an item, then its group. */
function SortView({ content, onDone }: ViewProps<'sort'>) {
  const t = useText();
  const [placed, setPlaced] = useState<Record<number, number>>({});
  const [chosen, setChosen] = useState<number | null>(null);
  const [wrong, setWrong] = useState(0);
  const left = content.items.map((_, n) => n).filter((n) => placed[n] === undefined);
  const drop = (group: number) => {
    if (chosen === null) return;
    if (content.items[chosen].group === group) {
      const all = { ...placed, [chosen]: group };
      setPlaced(all);
      if (Object.keys(all).length === content.items.length) onDone(starsForShare(content.items.length / (content.items.length + wrong)));
    } else setWrong(wrong + 1);
    setChosen(null);
  };
  return (
    <View style={styles.gap} testID="square-sort">
      <Text style={t.meta}>Tap an item, then the group it belongs to.</Text>
      <View style={styles.chipsRow}>
        {left.map((n) => <Choice key={n} label={content.items[n].text} onPress={() => setChosen(n)} state={chosen === n ? 'picked' : null} />)}
      </View>
      {content.groups.map((g, gi) => (
        <TouchableOpacity key={g} onPress={() => drop(gi)} style={[styles.box, t.card]} testID={`sort-group-${gi}`}>
          <Text style={t.head}>{g}</Text>
          <Text style={t.meta}>{content.items.filter((_, n) => placed[n] === gi).map((x) => x.text).join(', ') || 'Tap here to put the chosen item in'}</Text>
        </TouchableOpacity>
      ))}
      <Text style={t.meta} testID="sort-mistakes">{wrong ? `${wrong} in the wrong group` : ' '}</Text>
    </View>
  );
}

/** Hear a sentence read aloud and type it. */
function DictationView({ content, onDone }: ViewProps<'dictation'>) {
  const t = useText();
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState('');
  const [state, setState] = useState<'asking' | 'right' | 'wrong'>('asking');
  const [tries, setTries] = useState(0);
  const [right, setRight] = useState(0);
  const sentence = content.sentences[i];
  const last = i === content.sentences.length - 1;
  const play = () => { try { require('../atlasVoice/tts').speakIn(sentence, content.lang, { messageId: 'dictation' }); } catch (skippedError) { /* no voice on this phone */ logIgnored('SquareViews.tsx line 506')(skippedError); } };
  React.useEffect(play, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  const checkAnswer = () => {
    const ok = answersMatch(typed, sentence);
    setTries(tries + 1);
    if (ok) { setState('right'); setRight(right + (tries === 0 ? 1 : 0.5)); } else if (tries >= 1) setState('wrong'); else setTyped('');
  };
  const next = () => {
    if (last) { onDone(starsForShare(right / content.sentences.length)); return; }
    setI(i + 1); setTyped(''); setState('asking'); setTries(0);
  };
  return (
    <View style={styles.gap} testID="square-dictation">
      <Text style={t.meta}>{i + 1} of {content.sentences.length}</Text>
      <Button title="Play the sentence" variant="outline" onPress={play} testID="dictation-play" />
      <TextInput value={typed} onChangeText={setTyped} editable={state === 'asking'} multiline autoCapitalize="none" autoCorrect={false} placeholder="Type what you hear"
        placeholderTextColor={t.colors.textMuted} style={[styles.numberInput, { color: t.colors.text, borderColor: t.colors.border }]} testID="dictation-input" />
      {tries === 1 && state === 'asking' && <Text style={t.meta} testID="dictation-again">Not quite. Listen again and try once more.</Text>}
      {state === 'asking' && <Button title="Check" disabled={!typed.trim()} onPress={checkAnswer} testID="dictation-check" />}
      {state === 'right' && <Text style={{ color: t.colors.primary }} testID="dictation-right">Right: {sentence}</Text>}
      {state === 'wrong' && <Text style={{ color: t.colors.error }} testID="dictation-wrong">It was: {sentence}</Text>}
      {state !== 'asking' && <Button title={last ? 'Finish' : 'Next'} onPress={next} testID="dictation-next" />}
    </View>
  );
}

/**
 * Exact drills: made and marked by the app, so the answer key is always right. Typed answers are kept as you go and finished questions
 * are remembered, so leaving the square and coming back picks up where you were. Results also feed the Practice review.
 */
function DrillView({ content, onDone }: ViewProps<'drill'>) {
  const t = useText();
  const { progress, saveDraft, record, addSet, freshen } = useExerciseStore();
  const [firstOpen] = useState(() => {
    const open = content.exercises.findIndex((e) => !useExerciseStore.getState().progress[e.id]?.answered);
    return open < 0 ? 0 : open; // all marked before: a replay, which starts fresh
  });
  React.useEffect(() => {
    addSet(content.exercises);
    if (content.exercises.every((e) => useExerciseStore.getState().progress[e.id]?.answered)) freshen(content.exercises.map((e) => e.id));
  }, [addSet, freshen, content.exercises]);
  const [i, setI] = useState(firstOpen);
  const [verdict, setVerdict] = useState<Verdict | undefined>();
  const strictness = useAnswerStrictness((s) => s.strictness);
  const ex = content.exercises[i];
  if (!ex) return null;
  const last = i === content.exercises.length - 1;
  const rightCount = () => content.exercises.filter((e) => progress[e.id]?.answered && progress[e.id]?.last === true).length;
  const submit = () => { const v = check(ex, progress[ex.id]?.saved, strictness); setVerdict(v); record(ex.id, v.correct); };
  return (
    <ScrollView contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled" testID="square-drill">
      <Text style={t.meta}>{i + 1} of {content.exercises.length}</Text>
      <Text style={t.body} testID="drill-prompt">{ex.kind === 'testlet' ? 'Answer all parts' : ex.prompt}</Text>
      <Answer ex={ex} value={progress[ex.id]?.saved} onChange={(v) => saveDraft(ex.id, v)} verdict={verdict} colors={t.colors} />
      {verdict && <Text testID="drill-result" style={{ color: verdict.correct ? GOOD : t.colors.error }}>{verdict.correct ? 'Correct' : 'Not quite'}{verdict.note ? ` - ${verdict.note}` : ''}{!verdict.correct && ex.explain ? `. ${ex.explain}` : ''}</Text>}
      <Text style={t.meta}>Checked by the app with exact arithmetic.</Text>
      {!verdict
        ? <Button title="Check" onPress={submit} testID="drill-check" />
        : <Button title={last ? 'Finish' : 'Next'} testID={last ? 'drill-done' : 'drill-next'}
          onPress={() => { if (last) onDone(starsForShare(rightCount() / content.exercises.length)); else { setI(i + 1); setVerdict(undefined); } }} />}
    </ScrollView>
  );
}

/**
 * A game played from the topic's terms: crossword, word search, word scramble, memory match or guess-the-term. They are the same games the
 * project study tools have, so they play and score the same; the square finishes when the game does.
 */
function TermsGameView({ content, onDone }: ViewProps<'terms'>) {
  const t = useText();
  const [score, setScore] = useState<{ score: number; max: number } | null>(null);
  const activity = useMemo<StudyResult>(() => {
    const terms = content.terms.map((x) => ({ answer: x.answer, clue: x.clue, src: [] as number[] }));
    const base = { createdAt: 0, topic: '', sources: [], learningTerms: terms };
    if (content.game === 'crossword') return { ...base, kind: 'crossword', crossword: buildCrossword(terms) };
    if (content.game === 'wordsearch') return { ...base, kind: 'wordsearch', wordSearch: buildWordSearch(terms) };
    const data = content.game === 'memory' ? { terms, cards: buildPairs(terms, Math.min(8, terms.length), 7) } : { terms };
    return { ...base, kind: 'game', game: { type: content.game === 'memory' ? 'pairs' : content.game, data } };
  }, [content]);
  const noop = React.useCallback(() => undefined, []);
  // One stable function, and no update when the result is unchanged: the games report from an effect, so a new function or a new object each time would loop.
  const report = React.useCallback((s: number, m: number) => setScore((prev) => (prev && prev.score === s && prev.max === m ? prev : { score: s, max: m })), []);
  return (
    <ScrollView contentContainerStyle={styles.gap} keyboardShouldPersistTaps="handled" testID="square-terms">
      <GameFinishContext.Provider value={report}>
        {activity.kind === 'game'
          ? <ProjectGame result={activity} projectId="course-games" onOpenSource={noop} />
          : <ProjectLearningGame activity={activity} onOpenSource={noop} />}
      </GameFinishContext.Provider>
      {score
        ? <Button title="Finish" onPress={() => onDone(starsForShare(score.max ? score.score / score.max : 1))} testID="terms-done" />
        : <TouchableOpacity onPress={() => onDone(2)} testID="terms-skip"><Text style={t.meta}>Skip this game</Text></TouchableOpacity>}
    </ScrollView>
  );
}

export function SquareView({ content, onDone, terms }: { content: SquareContent; onDone: (stars: 1 | 2 | 3) => void; terms?: Array<TermEntry & { doc: string }> }) {
  switch (content.kind) {
    case 'lesson': return <LessonView content={content} onDone={onDone} />;
    case 'quiz': return <QuizView content={content} onDone={onDone} terms={terms} />;
    case 'cards': return <CardsView content={content} onDone={onDone} />;
    case 'match': return <MatchView content={content} onDone={onDone} />;
    case 'numeric': return <NumericView content={content} onDone={onDone} />;
    case 'worked': return <WorkedView content={content} onDone={onDone} />;
    case 'table': return <TableView content={content} onDone={onDone} />;
    case 'typed': return <TypedView content={content} onDone={onDone} />;
    case 'tablefill': return <TableFillView content={content} onDone={onDone} />;
    case 'terms': return <TermsGameView content={content} onDone={onDone} />;
    case 'sort': return <SortView content={content} onDone={onDone} />;
    case 'dictation': return <DictationView content={content} onDone={onDone} />;
    case 'order': return <OrderView content={content} onDone={onDone} />;
    case 'drill': return <DrillView content={content} onDone={onDone} />;
    case 'periodic': return <PeriodicView content={content} onDone={onDone} />;
    default: return <PracticeView content={content} onDone={onDone} />;
  }
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  flex: { flex: 1 },
  box: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  example: { borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 },
  kind: { borderLeftWidth: 3 },
  exampleLabel: { letterSpacing: 1 },
  section: { marginTop: 6 },
  sectionHead: { borderLeftWidth: 3, paddingLeft: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flash: { borderWidth: 1, borderRadius: 14, minHeight: 160, padding: 16, alignItems: 'center', justifyContent: 'center', gap: 10 },
  center: { textAlign: 'center' },
  step: { borderWidth: 1, borderRadius: 10, padding: 12 },
  input: { borderWidth: 1, borderRadius: 8, padding: 10, minHeight: 120, textAlignVertical: 'top' },
  shortInput: { minHeight: 70 },
  code: { fontFamily: 'monospace', fontSize: FONT_SIZE.body },
  tableRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  cell: { flex: 1, minWidth: 0, paddingVertical: 6 },
  headCell: { fontWeight: '400', textTransform: 'uppercase' },
  blank: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4 },
  chipsRow: { gap: 6 },
  numberInput: { borderWidth: 1, borderRadius: 8, padding: 10, fontSize: FONT_SIZE.title },
});

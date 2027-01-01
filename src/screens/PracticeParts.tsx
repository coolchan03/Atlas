import React, { useEffect, useState } from 'react';
import { DIFFICULTIES, type Difficulty } from '../study/difficulty';
import { Fold } from '../components/Fold';
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { CitationChips } from '../components/CitationChips';
import { ACCOUNTING_DRILLS, DRILL_LABELS, STATS_DRILLS, type DrillKind } from '../study/drills';
import { answerText, type Exercise, type Verdict } from '../study/exercises';
import { secondsLeft, type Exam, type ExamResult } from '../study/exam';
import { SESSION_MINUTES } from '../study/session';
import { variantOf } from '../study/drills';
import { Answer } from '../components/ExerciseAnswer';
import { good, st, type Colors } from '../components/practiceStyles';
const uiStyles = StyleSheet.create({
  wrongNoteInput: { minHeight: 50 },
  target: { minHeight: 48, justifyContent: 'center' },
});


const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** One drill type per button, so a single topic can be practised on its own. */
const DrillPicker: React.FC<{ kinds: DrillKind[]; onPick: (k: DrillKind) => void; colors: Colors }> = ({ kinds, onPick, colors }) => (
  <View style={st.wrap} testID="drill-picker">
    {kinds.map((k) => (
      <TouchableOpacity key={k} testID={`drill-${k}`} onPress={() => onPick(k)} accessibilityRole="button" accessibilityLabel={`${DRILL_LABELS[k]} drill`} style={[st.pill, uiStyles.target, { borderColor: colors.border }]}>
        <Text style={[st.small13, { color: colors.text }]}>{DRILL_LABELS[k]}</Text>
      </TouchableOpacity>
    ))}
  </View>
);

/** The exam: one question at a time, no feedback, a clock that ends it. */
export const ExamRunner: React.FC<{ exam: Exam; questions: Exercise[]; answers: Record<string, unknown>; onAnswer: (id: string, v: unknown) => void; onFinish: () => void; onSpent?: (id: string, seconds: number) => void; colors: Colors }> = ({ exam, questions, answers, onAnswer, onFinish, onSpent, colors }) => {
  const [index, setIndex] = useState(0);
  const shownAt = React.useRef(Date.now());
  const leave = (to?: number) => { const q0 = questions[index]; if (q0) onSpent?.(q0.id, (Date.now() - shownAt.current) / 1000); shownAt.current = Date.now(); if (to !== undefined) setIndex(to); };
  const [left, setLeft] = useState(secondsLeft(exam, Date.now()));
  useEffect(() => {
    const t = setInterval(() => { const l = secondsLeft(exam, Date.now()); setLeft(l); if (l <= 0) { clearInterval(t); onFinish(); } }, 1000);
    return () => clearInterval(t);
  }, [exam, onFinish]);
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [listing, setListing] = useState(false);
  const q = questions[index];
  if (!q) return null;
  const last = index === questions.length - 1;
  const isBlank = (id: string) => { const v = answers[id]; return v === undefined || v === '' || (Array.isArray(v) && v.length === 0); };
  const blank = questions.filter((x) => isBlank(x.id)).length;
  const flag = () => setFlagged((f) => { const next = new Set(f); if (!next.delete(q.id)) next.add(q.id); return next; });
  return (
    <View>
      <Text testID="exam-clock" style={[st.small12, { color: left < 60 ? colors.error : colors.textMuted }]}>Question {index + 1} of {questions.length}, {questions.length - blank} answered - {clock(left)} left</Text>
      <Text testID="exam-prompt" style={[st.prompt, { color: colors.text }]}>{q.kind === 'testlet' ? 'Answer all parts' : q.prompt}</Text>
      <Answer ex={q} value={answers[q.id]} onChange={(v) => onAnswer(q.id, v)} colors={colors} />
      <View style={st.wrap}>
        <TouchableOpacity onPress={flag} accessibilityRole="checkbox" accessibilityLabel={flagged.has(q.id) ? 'Remove flag from this question' : 'Flag this question to come back to'} accessibilityState={{ checked: flagged.has(q.id) }} style={uiStyles.target} testID="exam-flag"><Text style={[st.top10, { color: colors.primary }]}>{flagged.has(q.id) ? 'Flagged to come back to' : 'Flag to come back to'}</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setListing((v) => !v)} accessibilityRole="button" accessibilityLabel={listing ? 'Hide question list' : 'Show question list'} accessibilityState={{ expanded: listing }} style={uiStyles.target} testID="exam-list"><Text style={[st.gap, st.top10, { color: colors.primary }]}>{listing ? 'Hide question list' : 'All questions'}</Text></TouchableOpacity>
      </View>
      {listing ? (
        <View style={st.wrap}>
          {questions.map((x, i) => (
            <TouchableOpacity key={x.id} onPress={() => leave(i)} accessibilityRole="button" accessibilityLabel={`Question ${i + 1}, ${isBlank(x.id) ? 'blank' : 'answered'}${flagged.has(x.id) ? ', flagged' : ''}`} accessibilityState={{ selected: i === index }} style={[st.pill, uiStyles.target, { borderColor: i === index ? colors.primary : colors.border }]} testID={`exam-jump-${i + 1}`}>
              <Text style={[st.small13, { color: isBlank(x.id) ? colors.textMuted : colors.text }]}>{`${i + 1}${flagged.has(x.id) ? ' flagged' : ''}`}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {last && (blank > 0 || flagged.size > 0) ? <Text testID="exam-unfinished" style={[st.top10, { color: colors.error }]}>{`${blank} blank, ${flagged.size} flagged. Check the question list before you finish.`}</Text> : null}
      <View style={st.wrap}>
        {index > 0 && <Button title="Back" variant="ghost" onPress={() => leave(index - 1)} testID="exam-back" style={st.top14} />}
        <Button title={last ? 'Finish exam' : 'Next'} onPress={last ? () => { leave(); onFinish(); } : () => leave(index + 1)} testID={last ? 'exam-finish' : 'exam-next'} style={st.top14} />
      </View>
    </View>
  );
};

export const ExamResultView: React.FC<{ result: ExamResult; onReview: () => void; onDone: () => void; colors: Colors }> = ({ result, onReview, onDone, colors }) => (
  <View>
    <Text testID="exam-score" style={[st.prompt, { color: result.percent >= 70 ? good : colors.error }]}>{result.correct} of {result.total} correct ({result.percent}%)</Text>
    {!!result.pace && <Text testID="exam-pace" style={{ color: colors.textSecondary }}>About {result.pace.averageSeconds} seconds a question. Slowest topics: {result.pace.slowest.map((s) => `${s.topic} (${s.seconds}s)`).join(', ')}.</Text>}
    {result.unanswered > 0 && <Text style={{ color: colors.textSecondary }}>{result.unanswered} left blank (counted as wrong).</Text>}
    <Text style={[st.semi, st.top14, { color: colors.text }]}>By topic (weakest first)</Text>
    {result.byTopic.map((t) => <Text key={t.topic} style={{ color: colors.textSecondary }}>{t.topic}: {t.correct} of {t.total}</Text>)}
    {result.wrong.length > 0 && <Button title={`Review the ${result.wrong.length} I missed`} onPress={onReview} testID="exam-review" style={st.top14} />}
    <Button title="Done" variant="ghost" onPress={onDone} testID="exam-done" style={st.top6} />
  </View>
);

/** Missed questions as flashcards: tap to see the answer, then "Got it" removes it for now and "Again" puts it at the back. */
export const Flashcards: React.FC<{ cards: Exercise[]; onGotIt: (id: string) => void; onAgain: (id: string) => void; onStop: () => void; colors: Colors; answerFirst?: boolean }> = ({ cards, onGotIt, onAgain, onStop, colors, answerFirst }) => {
  const [flipped, setFlipped] = useState(false);
  const card = cards[0];
  if (!card) return <View><Text testID="cards-empty" style={{ color: colors.textSecondary }}>No cards left. Nice.</Text><Button title="Done" variant="ghost" onPress={onStop} style={st.top10} /></View>;
  const step = (fn: (id: string) => void) => () => { setFlipped(false); fn(card.id); };
  const question = card.kind === 'testlet' ? card.stem : card.prompt;
  const [front, back] = answerFirst ? [answerText(card), question] : [question, answerText(card)];
  return (
    <View>
      <Text style={[st.small12, { color: colors.textMuted }]}>{cards.length} card{cards.length === 1 ? '' : 's'} left{card.topic ? ` - ${card.topic}` : ''}</Text>
      <TouchableOpacity testID="card" onPress={() => setFlipped(!flipped)} accessibilityRole="button" accessibilityLabel={`Flashcard. ${flipped ? 'Answer shown' : 'Tap to see the answer'}`} accessibilityState={{ expanded: flipped }} style={[st.choice, { borderColor: colors.border }]}>
        <Text style={{ color: colors.text }}>{front}</Text>
        {flipped && <Text testID="card-answer" style={[st.top10, { color: good }]}>{back}</Text>}
        {flipped && !!card.explain && <Text testID="card-explain" style={[st.top6, { color: colors.textSecondary }]}>{card.explain}</Text>}
        {flipped && !!card.source?.quote && <Text testID="card-source" style={[st.small12, st.top6, { color: colors.textMuted }]}>From {card.source.doc}{card.source.page ? `, p. ${card.source.page}` : ''}: "{card.source.quote}"</Text>}
        {!flipped && <Text style={[st.small12, st.top10, { color: colors.textMuted }]}>Tap to see the answer</Text>}
      </TouchableOpacity>
      {flipped && <View style={st.wrap}>
        <Button title="Got it" onPress={step(onGotIt)} testID="card-got" style={st.top14} />
        <Button title="Again" variant="outline" onPress={step(onAgain)} testID="card-again" style={st.top14} />
      </View>}
      <Button title="Stop" variant="ghost" onPress={onStop} style={st.top6} />
    </View>
  );
};

/** A note on why a question was missed; kept with the question and shown when it comes back. */
const WhyWrong: React.FC<{ value?: string; onChange: (t: string) => void; colors: Colors }> = ({ value, onChange, colors }) => (
  <TextInput testID="why-wrong" value={value ?? ''} onChangeText={onChange} accessibilityLabel="Why did I get this wrong" placeholder="Why did I get this wrong? (a note for next time)" placeholderTextColor={colors.textMuted} multiline style={[st.input, st.top10, [{ borderColor: colors.border, color: colors.text }, uiStyles.wrongNoteInput]]} />
);

export interface HomeProps {
  level: Difficulty | null; setLevel: (l: Difficulty | null) => void;
  topic: string; setTopic: (t: string) => void; busy: boolean; note: string; pickDrill: boolean; setPickDrill: (b: boolean) => void;
  goalOn: boolean; goalLine: string | null; perDay: number; setGoalOn: (on: boolean) => void;
  scores: Array<{ topic: string; attempts: number; percent: number }>;
  onMake: () => void; onDrills: (kinds: DrillKind[]) => void; onStart: (topic?: string) => void; onMock: (count: number) => void; onSession: (minutes: number) => void; onCards: () => void; onClear: () => void;
  colors: Colors;
}

/** The start page: ways to begin practising. */
export const PracticeHome: React.FC<HomeProps> = (p) => (
  <View>
    {p.goalLine && <Text testID="goal-line" style={{ color: p.colors.textSecondary }}>{p.goalLine}</Text>}
    <View style={[st.wrap, st.top8]} testID="practice-level">
      {[{ id: null, label: 'All levels' }, ...DIFFICULTIES].map((d) => (
        <Button key={d.label} title={d.label} variant={p.level === d.id ? 'primary' : 'outline'} size="small" onPress={() => p.setLevel(d.id)} testID={`practice-level-${d.id ?? 'all'}`} style={st.top6} />
      ))}
    </View>
    <TextInput testID="practice-topic" value={p.topic} onChangeText={p.setTopic} accessibilityLabel="Topic or chapter" placeholder="Topic or chapter (optional)" placeholderTextColor={p.colors.textMuted} style={[st.input, st.top8, { borderColor: p.colors.border, color: p.colors.text }]} />
    <Button title={p.busy ? 'Writing questions…' : 'Make questions from my documents'} onPress={p.onMake} loading={p.busy} disabled={p.busy} testID="practice-make" style={st.top10} />
    <Text style={[st.small12, st.top10, { color: p.colors.textMuted }]}>Quick session: questions that fit the time, missed and due ones first.</Text>
    <View style={st.wrap}>
      {SESSION_MINUTES.map((m) => <Button key={m} title={`${m} min`} variant="outline" onPress={() => p.onSession(m)} testID={`practice-session-${m}`} style={st.top8} />)}
    </View>
    <Button title="Practise what I have (missed and due first)" variant="outline" onPress={() => p.onStart(p.topic.trim() || undefined)} testID="practice-start" style={st.top8} />
    <Text style={[st.small12, st.top10, { color: p.colors.textMuted }]}>Mock exam: questions spread evenly over every topic, 90 seconds each, with your pace by topic at the end.</Text>
    <View style={st.wrap}>
      {[10, 20, 50].map((n) => <Button key={n} title={`${n} questions`} variant="outline" onPress={() => p.onMock(n)} testID={`practice-mock-${n}`} style={st.top8} />)}
    </View>
    <Fold title="More ways to practise" testID="practice-more">
    <Button title="Flashcards from my misses" variant="outline" onPress={p.onCards} testID="practice-cards" style={st.top8} />
    <Button title="Accounting drills (balance sheet, interest, loans, statements...)" variant="outline" onPress={() => p.onDrills(ACCOUNTING_DRILLS)} testID="practice-drills" style={st.top8} />
    <Button title="Research statistics drills (doctoral courses)" variant="outline" onPress={() => p.onDrills(STATS_DRILLS)} testID="practice-stats-drills" style={st.top8} />
    <Button title={p.pickDrill ? 'Hide drill types' : 'Pick one drill type'} variant="ghost" onPress={() => p.setPickDrill(!p.pickDrill)} testID="practice-pick-drill" style={st.top6} />
    {p.pickDrill && <DrillPicker kinds={[...ACCOUNTING_DRILLS, ...STATS_DRILLS]} onPick={(k) => p.onDrills([k])} colors={p.colors} />}
    </Fold>
    {!!p.note && <Text testID="practice-note" style={[st.top10, { color: p.colors.textSecondary }]}>{p.note}</Text>}
    <View style={[st.wrap, st.top14]}>
      <Switch accessibilityLabel="Daily goal and streak" value={p.goalOn} onValueChange={p.setGoalOn} testID="goal-switch" />
      <Text style={[st.gap, { color: p.colors.textSecondary }]}>Daily goal and streak ({p.perDay} questions a day)</Text>
    </View>
    {p.scores.length > 0 && (
      <View style={st.top18}>
        <Text style={[st.semi, { color: p.colors.text }]}>Score by topic (weakest first)</Text>
        {p.scores.map((s) => (
          <TouchableOpacity key={s.topic} onPress={() => p.onStart(s.topic)} accessibilityRole="button" accessibilityLabel={`Practise ${s.topic}, ${s.percent} percent, ${s.attempts} tries`} style={[st.pad8, uiStyles.target]}>
            <Text style={{ color: s.percent < 60 ? p.colors.error : p.colors.text }}>{s.topic}: {s.percent}% ({s.attempts} tries)</Text>
          </TouchableOpacity>
        ))}
        <Button title="Clear my practice history" variant="ghost" onPress={p.onClear} testID="practice-clear" style={st.top6} />
      </View>
    )}
  </View>
);

export interface RunProps {
  current: Exercise; left: number; value: unknown; earlierNote?: string; verdict?: Verdict; note?: string;
  onDraft: (v: unknown) => void; onCheck: () => void; onNext: () => void; onStop: () => void; onNote: (t: string) => void; onSimilar: () => void; colors: Colors;
}

/** One question: the answer widget, the verdict with its source, and a note box after a miss. */
export const PracticeRun: React.FC<RunProps> = (p) => (
  <View>
    <Text style={[st.small12, { color: p.colors.textMuted }]}>{p.left} left{p.current.topic ? ` - ${p.current.topic}` : ''}</Text>
    <Text testID="practice-prompt" style={[st.prompt, { color: p.colors.text }]}>{p.current.kind === 'testlet' ? 'Answer all parts' : p.current.prompt}</Text>
    {!!p.earlierNote && !p.verdict && <Text testID="earlier-note" style={[st.top8, { color: p.colors.textSecondary }]}>Your note from last time: {p.earlierNote}</Text>}
    <Answer ex={p.current} value={p.value} onChange={p.onDraft} verdict={p.verdict} colors={p.colors} />
    {p.verdict && (
      <View style={st.top14}>
        <Text testID="practice-result" style={[st.semi, { color: p.verdict.correct ? good : p.colors.error }]}>{p.verdict.correct ? 'Correct' : 'Not quite'}{p.verdict.note ? ` - ${p.verdict.note}` : ''}</Text>
        {!!p.current.explain && <Text style={[st.top4, { color: p.colors.textSecondary }]}>{p.current.explain}</Text>}
        {p.current.source && <CitationChips cites={[{ title: p.current.source.doc, page: p.current.source.page, section: p.current.source.section, quote: p.current.source.quote, verified: true }]} />}
        {!p.verdict.correct && <WhyWrong value={p.note} onChange={p.onNote} colors={p.colors} />}
      </View>
    )}
    {!!p.verdict && !p.verdict.correct && !!variantOf(p.current) && <Button title="Try a similar one (new numbers)" variant="outline" onPress={p.onSimilar} testID="practice-similar" style={st.top8} />}
    <Button title={p.verdict ? 'Next' : 'Check'} onPress={p.verdict ? p.onNext : p.onCheck} testID={p.verdict ? 'practice-next' : 'practice-check'} style={st.top14} />
    <Button title="Stop" variant="ghost" onPress={p.onStop} style={st.top6} />
  </View>
);

/** The line above a running set, such as how many questions a quick session has and about how long it takes. */
export const RunNote: React.FC<{ note: string; colors: Colors }> = ({ note, colors }) => (note ? <Text testID="practice-session-note" style={{ color: colors.textSecondary }}>{note}</Text> : null);

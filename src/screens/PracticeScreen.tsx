import { showError } from '../utils/showError';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { st } from '../components/practiceStyles';
import { ExamResultView, ExamRunner, Flashcards, PracticeHome, PracticeRun, RunNote } from './PracticeParts';
import { useProjectStore } from '../stores';
import { keepScreenOn } from '../atlasVoice/tts';
import { check, missedExercises, practiceSet, streak, topicScores, useExerciseStore, type Exercise, type Verdict } from '../study/exercises';
import { planSession } from '../study/session';
import { generatePractice } from '../study/practice';
import type { Difficulty } from '../study/difficulty';
import { makeDrillSet, variantOf, type DrillKind } from '../study/drills';
import { buildMockExam, gradeExam, paceOf, type Exam, type ExamResult } from '../study/exam';
import { QuestionImport } from './learningReliability/QuestionImport';
import { addToPractice } from '../cpa/importQuestions';
import { useCpa } from '../cpa/store';
import { pickAndAddFiles, summarize } from '../learning/documents';
import { whatToTry } from '../utils/whatToTry';
import { useAnswerStrictness } from '../study/answerStrictnessStore';
import { StrictnessToggle } from '../study/StrictnessToggle';
import { ImportSetPanel } from '../study/ImportSetPanel';
import { AfterExam, ExamHistory } from './ExamHistoryParts';
import { examRecord, historyFor, trendLine } from '../study/examHistory';
import { StudyCardsBar } from '../study/StudyCardsBar';
import { ConnectButton } from '../connect/ConnectButton';
import { localDay } from '../utils/localDay';
import { ICON_BUTTON } from '../constants/touch';

const todayKey = () => localDay();

export const PracticeScreen: React.FC = () => {
  const wide = useWideLayout(1100);
  const navigation = useNavigation<any>();
  const { projectId, examCode, topic: startTopic } = (useRoute<any>().params ?? {}) as { projectId?: string; examCode?: string; topic?: string };
  const { colors } = useTheme();
  const project = useProjectStore((s) => s.projects.find((p) => p.id === projectId));
  const { exercises, progress, daily, goal, addSet, record, saveDraft, freshen, setNote: saveNote, setGoal, clearProject, clearExam, exams, keepExam, removeExam } = useExerciseStore();
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<Exercise[]>([]);
  const [verdict, setVerdict] = useState<Verdict | undefined>();
  const [note, setNote] = useState('');
  const [exam, setExam] = useState<Exam | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<ExamResult | null>(null);
  const [given, setGiven] = useState<Record<string, unknown>>({});
  const [cards, setCards] = useState<Exercise[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [answerFirst, setAnswerFirst] = useState(false);
  const [importing, setImporting] = useState(false);
  // An exam's checklist topics, when this project is one, so imported questions are filed under them.
  const cpaExams = useCpa((s) => s.exams);
  const checklistTopics = useMemo(() => Object.values(cpaExams).find((e) => (examCode ? e === cpaExams[examCode as keyof typeof cpaExams] : e?.projectId === projectId))?.topics.map((t) => t.name) ?? [], [cpaExams, projectId, examCode]);
  const [pickDrill, setPickDrill] = useState(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  // Only this project's questions (and older ones that belong to no project), so one CPA exam never mixes with another.
  const [level, setLevel] = useState<Difficulty | null>(null);
  // With a level chosen, only the questions written at that level: practice, mock exams and flashcards all follow it.
  // With an exam code, strictly that exam's questions: FAR can never mix with AUD, even in one shared project or with no project.
  const inScope = useCallback((e: Exercise) => (examCode ? e.examCode === examCode : !e.projectId || e.projectId === projectId), [examCode, projectId]);
  const all = useMemo(() => Object.values(exercises).filter((e) => inScope(e) && (!level || e.level === level)), [exercises, inScope, level]);
  const current = queue[0];
  const history = useMemo(() => historyFor(exams, { projectId, examCode }), [exams, examCode, projectId]);
  const today = todayKey();

  // A timed exam keeps the screen on, and lets it sleep again afterwards or when leaving.
  useEffect(() => { keepScreenOn(!!exam, 'practice'); return () => keepScreenOn(false, 'practice'); }, [exam]);

  const queueUp = (list: Exercise[]) => { freshen(list.map((e) => e.id)); setVerdict(undefined); setQueue(list); };
  const makeFor = async (forTopic: string) => {
    setBusy(true); setNote('');
    try {
      if (!projectId) throw new Error('Questions are made from the documents in a project. Organize your study in a project first, or import your own question bank.');
      const r = await generatePractice(projectId, forTopic, { level: level ?? undefined, examCode });
      setNote(`${r.added} questions added${r.dropped ? ', '.concat(String(r.dropped), ' skipped (', String(r.reasons.join(', ')), ')') : ''}.`);
      const fresh = useExerciseStore.getState();
      queueUp(practiceSet(Object.values(fresh.exercises).filter((e) => inScope(e) && (!level || e.level === level)), fresh.progress, { topic: forTopic.trim() || undefined }));
    } catch (e: any) { Alert.alert('Could not make questions', whatToTry(e)); } finally { setBusy(false); }
  };
  const make = () => makeFor(topic);
  // Opened from a checklist: a short quiz on that topic, from the questions already there or new ones from the documents.
  useEffect(() => {
    if (!startTopic) return;
    setTopic(startTopic);
    const fresh = useExerciseStore.getState();
    const have = practiceSet(Object.values(fresh.exercises).filter(inScope), fresh.progress, { topic: startTopic, count: 5 });
    if (have.length >= 5) queueUp(have); else void makeFor(startTopic);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const drills = (kinds: DrillKind[]) => { const set = makeDrillSet(8, Date.now() % 100000, kinds); addSet(set); setNote(''); setPickDrill(false); queueUp(set); };
  const start = (t?: string) => { queueUp(practiceSet(all, progress, { topic: t })); if (!all.length) setNote('No questions yet. Make some from your documents.'); };
  const submit = () => { if (!current) return; const v = check(current, progress[current.id]?.saved, useAnswerStrictness.getState().strictness); setVerdict(v); record(current.id, v.correct); };
  const next = () => { setVerdict(undefined); setQueue((q) => q.slice(1)); };
  // After a miss on a drill: a new question of the same kind, with new numbers, worked out by code. It replaces this one in the queue.
  const similar = () => { const v = current ? variantOf(current) : null; if (!v) return; addSet([v]); setVerdict(undefined); setQueue((q) => [v, ...q.slice(1)]); };

  const timesRef = useRef<Record<string, number>>({});
  const sit = (paper: Exam) => { setAnswers({}); setResult(null); timesRef.current = {}; setExam(paper); };
  const startMock = (count: number) => {
    if (!all.length) { setNote('No questions yet. Make some from your documents, or start some drills first.'); return; }
    sit(buildMockExam(all, progress, { count: Math.min(count, all.length) }));
  };
  // The same questions again; ones since deleted are left out.
  const retake = (ids: string[]) => {
    const still = ids.filter((id) => exercises[id]);
    if (!still.length) { setNote('Those questions are no longer saved.'); return; }
    freshen(still);
    sit({ ids: still, minutes: Math.max(1, Math.ceil(still.length * 1.5)), startedAt: Date.now() });
  };
  const finishExam = useCallback(() => {
    if (!exam) return;
    const bank = useExerciseStore.getState().exercises;
    const graded = { ...gradeExam(exam, bank, answersRef.current), pace: paceOf(exam, bank, timesRef.current) };
    exam.ids.forEach((id) => { if (bank[id]) record(id, !graded.wrong.includes(id)); });
    keepExam(examRecord(exam, graded, { projectId, examCode }));
    setGiven(answersRef.current); setResult(graded); setExam(null);
  }, [exam, record, keepExam, projectId, examCode]);
  const reviewMisses = () => { if (result) { queueUp(result.wrong.map((id) => exercises[id]).filter(Boolean)); setResult(null); } };
  const startSession = (minutes: number) => { const plan = planSession(all, progress, minutes); if (plan.set.length) queueUp(plan.set); setNote(plan.note); };
  const startCards = () => { const missed = missedExercises(all, progress); setAnswerFirst(false); if (missed.length) setCards(missed); else setNote('Nothing missed yet, so no flashcards.'); };
  const confirmClear = () => Alert.alert('Clear practice history?', `This deletes the saved practice questions, scores and notes for ${examCode ? String(examCode).concat(' only') : 'this project only'}. Nothing else is touched.`, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => { if (examCode) clearExam(examCode); else if (projectId) clearProject(projectId); setNote('Practice history cleared.'); } },
  ]);

  const done = daily[today] ?? 0;
  const days = streak(daily, today, goal.perDay);
  const home = !current && !exam && !result && !cards;
  return (
    <SafeAreaView style={[st.flex, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={st.header}>
        <TouchableOpacity style={ICON_BUTTON} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back"><Icon name="arrow-left" size={22} color={colors.text} /></TouchableOpacity>
        <Text style={[st.title, { color: colors.text }]}>{(() => { const name = examCode ?? project?.name; return name ? `Practice: ${name}` : 'Practice'; })()}</Text>
        <ConnectButton />
      </View>
      <ScrollView contentContainerStyle={[st.content, wide.column]} keyboardShouldPersistTaps="handled">
        {exam && <ExamRunner exam={exam} questions={exam.ids.map((id) => exercises[id]).filter(Boolean)} answers={answers} onAnswer={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} onFinish={finishExam} onSpent={(id, s) => { timesRef.current[id] = (timesRef.current[id] ?? 0) + s; }} colors={colors} />}
        {result && (
          <View>
            <ExamResultView result={result} onReview={reviewMisses} onDone={() => setResult(null)} colors={colors} />
            <AfterExam result={result} bank={exercises} given={given} trend={trendLine(history)}
              onAsk={(starter) => navigation.navigate('Chat', { projectId, starter })} onWeakest={(t) => { setResult(null); start(t); }}
              onRetake={() => retake(history[0].ids)} colors={colors} />
          </View>
        )}
        {cards && (
          <Flashcards cards={cards} colors={colors} answerFirst={answerFirst} onStop={() => setCards(null)}
            onGotIt={(id) => setCards((c) => (c ?? []).filter((x) => x.id !== id))}
            onAgain={(id) => setCards((c) => { const me = (c ?? []).find((x) => x.id === id); return me ? [...(c ?? []).filter((x) => x.id !== id), me] : c; })} />
        )}
        {home && (
          <View>
            <TouchableOpacity onPress={() => setAdding((v) => !v)} accessibilityRole="button" accessibilityLabel="Add your own questions or files" accessibilityState={{ expanded: adding }} testID="practice-add"><Text style={{ color: colors.primary }}>{adding ? 'Hide' : 'Add your own questions or files'}</Text></TouchableOpacity>
            <StrictnessToggle />
            <TouchableOpacity onPress={() => setImporting((v) => !v)} accessibilityRole="button" accessibilityLabel="Import a quiz or exam" accessibilityState={{ expanded: importing }} testID="practice-import-set"><Text style={{ color: colors.primary }}>{importing ? 'Hide the importer' : 'Import a Quizlet set, quiz or exam'}</Text></TouchableOpacity>
            {importing && <ImportSetPanel scope={{ projectId, examCode }} topics={checklistTopics} />}
            <StudyCardsBar questions={all} onStudy={(list, reverse) => { setAnswerFirst(reverse); setCards(list); }} />
            {adding && (
              <View>
                <QuestionImport topics={checklistTopics} onAdded={() => undefined} onConfirm={(items) => { const r = addToPractice(items, { projectId, examCode }, checklistTopics); return `${r.added} questions added${r.repeats ? ', '.concat(String(r.repeats), ' skipped because they were already there') : ''}.`; }} />
                {!!projectId && (                <TouchableOpacity onPress={() => { pickAndAddFiles(projectId, setNote).then((r) => { if (r) setNote(summarize(r)); }).catch((e: any) => showError('Could not add those', e)); }} accessibilityRole="button" accessibilityLabel="Add files to this project" testID="practice-add-files">
                  <Text style={{ color: colors.primary }}>Add files to this project (textbooks, notes)</Text>
                </TouchableOpacity>)}
              </View>
            )}
          </View>
        )}
        {home && (
          <View>
          <PracticeHome level={level} setLevel={setLevel} topic={topic} setTopic={setTopic} busy={busy} note={note} pickDrill={pickDrill} setPickDrill={setPickDrill}
            goalOn={goal.on} perDay={goal.perDay} setGoalOn={(on) => setGoal({ on })}
            goalLine={goal.on ? `Today: ${done} of ${goal.perDay} questions. Streak: ${days} day${days === 1 ? '' : 's'}.` : null}
            scores={topicScores(all, progress)} onMake={make} onDrills={drills} onStart={start} onMock={startMock} onSession={startSession} onCards={startCards} onClear={confirmClear} colors={colors} />
          <ExamHistory history={history} onRetake={(r) => retake(r.ids)} onRemove={removeExam} colors={colors} />
          </View>
        )}
        {current && <RunNote note={note} colors={colors} />}
        {current && (
          <PracticeRun current={current} left={queue.length} value={progress[current.id]?.saved} earlierNote={progress[current.id]?.note} verdict={verdict} note={progress[current.id]?.note}
            onDraft={(v) => saveDraft(current.id, v)} onCheck={submit} onNext={next} onSimilar={similar} onStop={() => { setQueue([]); setVerdict(undefined); }}
            onNote={(t) => saveNote(current.id, t)} colors={colors} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

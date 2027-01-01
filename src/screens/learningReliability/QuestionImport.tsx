import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { documentService } from '../../services/documentService';
import { addImportedQuestions } from '../../learning/importService';
import { divide, normalizeQuestionsReport, type ImportTarget, type NormalizedQuestion } from '../../learning/questionImport';
import { parseQuestionTable } from '../../learning/questionTable';
import { sectionStyles as s } from './sectionStyles';
import { whatToTry } from '../../utils/whatToTry';

const TARGETS: Array<{ id: ImportTarget; label: string; note: string }> = [
  { id: 'study', label: 'Study them', note: 'The learner researches each question and writes reports.' },
  { id: 'exam', label: 'Exam only', note: 'Never studied: they measure how well it learned.' },
  { id: 'split', label: 'Split', note: 'Every fourth question is held back for the exam, the rest are studied.' },
];

/** Adds the reviewed questions and returns the plain message to show. Pure except for the store write it calls. */
function addQuestions(input: { subjectId: string; found: NormalizedQuestion[]; target: ImportTarget; onConfirm?: (items: NormalizedQuestion[]) => string }): string {
  if (input.onConfirm) return input.onConfirm(input.found);
  const outcome = addImportedQuestions(input.subjectId, input.found, input.target);
  return `${outcome.study} to study, ${outcome.exam} to the exam${outcome.repeats ? ', '.concat(String(outcome.repeats), ' skipped because they were already there') : ''}.`;
}

/** Where imported questions go: study them, keep them for the exam, or split them. */
const TargetChooser: React.FC<{ target: ImportTarget; onChange: (target: ImportTarget) => void; colors: ReturnType<typeof useTheme>['colors'] }> = ({ target, onChange, colors }) => (
  <View style={s.row}>
    {TARGETS.map((t) => {
      const selected = target === t.id;
      return (
        <TouchableOpacity key={t.id} onPress={() => onChange(t.id)} accessibilityRole="radio" accessibilityLabel={t.label} accessibilityState={{ selected }} testID={`import-target-${t.id}`}
          style={[s.chip, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary : colors.surface }]}>
          <Text style={{ color: selected ? colors.background : colors.text }}>{t.label}</Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

/** One reviewed question and its remove action. */
const QuestionReviewItem: React.FC<{ question: NormalizedQuestion; onRemove: () => void; colors: ReturnType<typeof useTheme>['colors'] }> = ({ question, onRemove, colors }) => (
  <View style={s.row}>
    <View style={s.grow}>
      <Text style={{ color: colors.text }}>{question.question}</Text>
      <Text style={[s.small, { color: colors.textSecondary }]}>{question.options ? `Choices: ${question.options.join(' / ')}. ` : ''}Answer: {question.answer}</Text>
    </View>
    <TouchableOpacity onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${question.question}`}><Text style={{ color: colors.error }}>Remove</Text></TouchableOpacity>
  </View>
);

/** Paste or choose a test; the AI reads it into questions with answers; check them, then add them to this subject. */
/** `onConfirm` sends the questions somewhere else (an exam's practice bank) and returns what to tell the person; `topics` lets the AI file each question under one. */
// eslint-disable-next-line complexity -- one form owns source, busy, review and target states.
export const QuestionImport: React.FC<{ subjectId?: string; onAdded: () => void; topics?: string[]; onConfirm?: (items: NormalizedQuestion[]) => string }> = ({ subjectId = '', onAdded, topics, onConfirm }) => {
  const { colors } = useTheme();
  const [source, setSource] = useState('');
  const [found, setFound] = useState<NormalizedQuestion[] | null>(null);
  const [target, setTarget] = useState<ImportTarget>('study');
  const [busy, setBusy] = useState(false);

  const read = async () => {
    setBusy(true);
    try {
      const ask = (system: string, user: string) => require('../../study/engine').askModel(system, user);
      // A table (CSV or tab-separated) is read in code, with no AI and no size limit.
      const table = parseQuestionTable(source);
      const report = table ? null : await normalizeQuestionsReport(source, ask, topics);
      const items = table ?? report!.questions;
      if (report?.capped) Alert.alert('Stopped at the safety limit', `Read ${report.piecesRead} of ${report.pieces} parts of the text and found ${items.length} questions. Add these, then import the rest again; nothing was dropped silently.`);
      if (!items.length) Alert.alert('No questions found', 'The AI could not find questions with answers in that text. Each question needs its answer written next to it.');
      setFound(items.length ? items : null);
    } catch (e: any) { Alert.alert('Could not read the questions', whatToTry(e)); } finally { setBusy(false); }
  };
  const chooseFile = async () => {
    const { pick, types, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
    try {
      const [file] = await pick({ type: [types.allFiles], mode: 'import', allowMultiSelection: false });
      if (file) setSource(await documentService.textFromPicked(file.uri, file.name ?? 'questions.txt', 2000000));
    } catch (e: any) {
      if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED)) Alert.alert('Could not open that file', whatToTry(e));
    }
  };
  const add = () => {
    if (!found) return;
    try {
      Alert.alert('Added', addQuestions({ subjectId, found, target, onConfirm }));
      setFound(null); setSource(''); onAdded();
    } catch (e) {
      Alert.alert('Could not add the questions', whatToTry(e));
    }
  };
  const split = found ? divide(found, target) : null;

  return (
    <View style={[s.card, { borderColor: colors.border }]} testID="question-import">
      <Text style={[s.title, { color: colors.text }]}>{onConfirm ? 'Add a question bank or quiz' : 'Add your own questions'}</Text>
      <Text style={[s.note, { color: colors.textSecondary }]}>Paste a test, quiz or exam paper in any layout, or choose a file. The AI puts it in one standard form. You check the questions and answers before anything is added.</Text>
      <TextInput testID="import-source" value={source} onChangeText={setSource} multiline accessibilityLabel="Questions or test text" placeholder={'1. What is the boiling point of water at sea level?\nAnswer: 100 C\n\n2. Which is a noble gas? a) Oxygen b) Neon c) Iron\nAnswer: b'} placeholderTextColor={colors.textMuted}
        style={[s.input, s.multiline, { color: colors.text, borderColor: colors.border }]} />
      <View style={s.row}>
        <TouchableOpacity onPress={chooseFile} disabled={busy} style={[s.button, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Choose a file" accessibilityState={{ disabled: busy }}><Text style={{ color: busy ? colors.textMuted : colors.text }}>Choose a file</Text></TouchableOpacity>
        <TouchableOpacity onPress={read} disabled={busy || source.trim().length < 15} style={[s.button, { borderColor: busy || source.trim().length < 15 ? colors.border : colors.primary }]} accessibilityRole="button" accessibilityLabel="Read questions from the text or file" accessibilityState={{ disabled: busy || source.trim().length < 15, busy }} testID="import-read">
          {busy ? <ActivityIndicator color={colors.primary} accessibilityLabel="Reading questions" /> : <Text style={{ color: source.trim().length < 15 ? colors.textMuted : colors.primary }}>Read the questions</Text>}
        </TouchableOpacity>
      </View>
      {found && (
        <View testID="import-review">
          <Text style={[s.title, { color: colors.text }]}>{found.length} question{found.length === 1 ? '' : 's'} found</Text>
          {found.map((q, index) => (
            // Two questions can share the same wording; the position keeps the key unique.
            <QuestionReviewItem key={`${q.question}-${index}`} question={q} colors={colors} onRemove={() => setFound((f) => (f ? f.filter((x) => x !== q) : f))} />
          ))}
          {!onConfirm && <TargetChooser target={target} onChange={setTarget} colors={colors} />}
          {!onConfirm && <Text style={[s.small, { color: colors.textSecondary }]}>{TARGETS.find((t) => t.id === target)!.note} {split ? `${split.study.length} to study, ${split.exam.length} to the exam.` : ''}</Text>}
          <TouchableOpacity onPress={add} disabled={!found.length || busy} accessibilityState={{ disabled: !found.length || busy }} style={[s.button, { borderColor: !found.length || busy ? colors.border : colors.primary }]} accessibilityRole="button" accessibilityLabel={onConfirm ? 'Add questions to practice' : 'Add questions to this subject'} testID="import-add"><Text style={{ color: !found.length || busy ? colors.textMuted : colors.primary }}>{onConfirm ? 'Add to practice' : 'Add to this subject'}</Text></TouchableOpacity>
        </View>
      )}
    </View>
  );
};

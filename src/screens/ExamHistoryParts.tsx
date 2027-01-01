/** After a mock exam: what was missed and why. Before the next: the scores so far. */
import React, { useState } from 'react';
import { Clipboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { good, st, type Colors } from '../components/practiceStyles';
import { answerText, type Exercise } from '../study/exercises';
import { askAboutMiss, givenText, percentOf, questionText, resultText } from '../study/examHistory';
import type { ExamRecord } from '../study/examRecords';
import type { ExamResult } from '../study/exam';
import { SIZES } from '../design/tokens';

const styles = StyleSheet.create({
  tap: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
});

/** A stored result with a damaged or missing timestamp still lists safely, without inventing a day. */
function examDate(at: number): string {
  const date = new Date(at);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : 'Unknown date';
}

export interface AfterExamProps {
  result: ExamResult; bank: Record<string, Exercise>; given: Record<string, unknown>; trend: string;
  onAsk: (message: string) => void; onWeakest: (topic: string) => void; onRetake: () => void; colors: Colors;
}

export const AfterExam: React.FC<AfterExamProps> = ({ result, bank, given, trend, onAsk, onWeakest, onRetake, colors }) => {
  const missed = result.wrong.map((id) => bank[id]).filter(Boolean);
  const [showing, setShowing] = useState(false);
  const [copied, setCopied] = useState(false);
  const weakest = result.byTopic.find((t) => t.correct < t.total);
  return (
    <View testID="exam-after">
      {trend ? <Text testID="exam-trend" style={[st.top6, { color: colors.textSecondary }]}>{trend}</Text> : null}
      {weakest ? <Button title={`Practise ${weakest.topic}`} variant="outline" onPress={() => onWeakest(weakest.topic)} testID="exam-weakest" style={st.top8} /> : null}
      {missed.length ? <Button title={showing ? 'Hide the answers' : 'See what I missed, with answers'} variant="outline" onPress={() => setShowing((v) => !v)} testID="exam-answers" style={st.top8} /> : null}
      {showing && missed.map((ex) => (
        <View key={ex.id} style={[st.choice, { borderColor: colors.border }]} testID={`exam-missed-${ex.id}`}>
          <Text style={{ color: colors.text }}>{questionText(ex)}</Text>
          <Text style={[st.top6, { color: colors.error }]}>{`Your answer: ${givenText(ex, given[ex.id])}`}</Text>
          <Text style={[st.top4, { color: good }]}>{`Right answer: ${answerText(ex)}`}</Text>
          {ex.explain ? <Text style={[st.top4, { color: colors.textSecondary }]}>{ex.explain}</Text> : null}
          <TouchableOpacity style={styles.tap} onPress={() => onAsk(askAboutMiss(ex, given[ex.id]))} accessibilityRole="button"
            accessibilityLabel={`Ask about this missed question: ${questionText(ex).slice(0, 80)}`} testID={`exam-ask-${ex.id}`}>
            <Text style={[st.top6, { color: colors.primary }]}>Ask about this one</Text>
          </TouchableOpacity>
        </View>
      ))}
      <View style={st.wrap}>
        <Button title="Sit this exam again" variant="ghost" onPress={onRetake} testID="exam-retake" style={st.top8} />
        <Button title={copied ? 'Copied' : 'Copy the result'} variant="ghost" onPress={() => { Clipboard.setString(resultText(result)); setCopied(true); }} testID="exam-copy" style={st.top8} />
      </View>
    </View>
  );
};

export const ExamHistory: React.FC<{ history: ExamRecord[]; onRetake: (record: ExamRecord) => void; onRemove: (id: string) => void; colors: Colors }> = ({ history, onRetake, onRemove, colors }) => {
  const [all, setAll] = useState(false);
  if (!history.length) return null;
  return (
    <View style={st.top18} testID="exam-history">
      <Text accessibilityRole="header" style={[st.semi, { color: colors.text }]}>Past mock exams</Text>
      {history.slice(0, all ? history.length : 5).map((r) => {
        const when = examDate(r.at);
        return (
          <View key={r.id} style={[st.wrap, st.pad8]}>
            <Text style={{ color: percentOf(r) >= 70 ? good : colors.text }} testID={`exam-past-${r.id}`}>{`${when}: ${r.correct} of ${r.total} (${percentOf(r)}%)`}</Text>
            <TouchableOpacity style={styles.tap} onPress={() => onRetake(r)} accessibilityRole="button"
              accessibilityLabel={`Sit the exam from ${when} again`} testID={`exam-again-${r.id}`}><Text style={[st.gap, { color: colors.primary }]}>Sit again</Text></TouchableOpacity>
            <TouchableOpacity style={styles.tap} onPress={() => onRemove(r.id)} accessibilityRole="button"
              accessibilityLabel={`Remove the result from ${when}`} testID={`exam-remove-${r.id}`}><Text style={[st.gap, { color: colors.textMuted }]}>Remove</Text></TouchableOpacity>
          </View>
        );
      })}
      {history.length > 5 ? <Button title={all ? 'Show fewer' : `Show all ${history.length}`} variant="ghost" onPress={() => setAll((v) => !v)} testID="exam-history-all" /> : null}
    </View>
  );
};

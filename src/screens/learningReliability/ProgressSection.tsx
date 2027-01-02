import React, { useCallback, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../../theme';
import { ErrorState } from '../../components/ErrorState';
import { learningKnowledgeDb, type OpenContradiction } from '../../learning/knowledgeDb';
import { MasteryStore, type MasterySummary } from '../../learning/masteryStore';
import { exams } from '../../learning/engine';
import { improvementSummary, retestNote } from '../../learning/exams';
import { loadAllCards, summarizeCards, type KnowledgeCard } from '../../learning/knowledgeCards';
import { useKnowledgeReviewPrefs } from '../../learning/knowledgeReviewPrefs';
import { MistakeReviewSection } from './MistakeReviewSection';
import { KnowledgeGraphSection } from './KnowledgeGraphSection';
import { useLearningStore } from '../../learning/store';
import { sectionStyles as s } from './sectionStyles';

const mastery = new MasteryStore(learningKnowledgeDb);
const per = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));

interface Progress {
  mastery: MasterySummary;
  rate: { verified: number; hours: number; perHour: number };
  conflicts: OpenContradiction[];
  improvement: string;
  retest: string;
}

function load(): Progress {
  return {
    mastery: mastery.summary(null), rate: learningKnowledgeDb.verificationRate(),
    conflicts: learningKnowledgeDb.openContradictions(5), improvement: improvementSummary(exams.history(40)), retest: retestNote(exams.history(40)),
  };
}

/** What has been learned and how well it is kept: review progress, conflicts to settle, and the measured effect of memory. */
export const ProgressSection: React.FC<{ refreshKey: number; onChanged: () => void; onReviewClaim: (id: string) => void }> = ({ refreshKey, onChanged, onReviewClaim }) => {
  const { colors } = useTheme();
  const [data, setData] = useState<Progress | null>(null);
  const [problem, setProblem] = useState('');
  const [allCards, setAllCards] = useState<KnowledgeCard[] | null>(null);
  const days = useKnowledgeReviewPrefs(st => st.days);
  const cards = allCards ? summarizeCards(allCards) : null;
  useFocusEffect(useCallback(() => {
    try { setData(load()); setProblem(''); } catch (e: any) { setProblem(String(e?.message || e)); }
    const subjects = Object.entries(useLearningStore.getState().config).map(([agentId, c]) => ({ agentId, topic: (c as { topic?: string })?.topic ?? '' }));
    let active = true;
    loadAllCards(subjects).then(all => { if (active) setAllCards(all); }).catch(() => { if (active) setAllCards(null); });
    return () => { active = false; };
  }, [refreshKey, days])); // eslint-disable-line react-hooks/exhaustive-deps
  const resolve = (c: OpenContradiction) => Alert.alert('Mark this conflict as resolved?', 'Do this after you reviewed both claims below. It records that you settled it.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Resolved', onPress: () => {
      try {
        learningKnowledgeDb.resolveContradiction(c.id, 'Settled by the device owner after review');
        onChanged();
      } catch (e: any) {
        Alert.alert('Conflict not settled', String(e?.message || e));
      }
    } },
  ]);
  if (problem) return <ErrorState message={problem} retry={{ onPress: onChanged }} />;
  if (!data) return null;
  return (
    <View testID="learning-progress">
      <View style={[s.card, { borderColor: colors.border }]}>
        <Text style={[s.title, { color: colors.text }]}>How well it is kept</Text>
        <Text style={[s.note, { color: colors.textSecondary }]}>
          {data.mastery.tracked} topics tracked, {data.mastery.due} due for review, {data.mastery.mastered} well remembered.
          {data.rate.verified ? ` You verified ${data.rate.verified} claims, about ${per(data.rate.perHour)} per hour since learning began.` : ' No claim has been verified by you yet.'}
        </Text>
        <Text style={[s.note, { color: colors.textSecondary }]} testID="learning-improvement">{data.improvement}</Text>
        {!!cards && <Text style={[s.note, { color: colors.textSecondary }]} testID="learning-cards">
          {cards.total ? `Knowledge cards: ${cards.verified} checked, ${cards.candidate + cards.needsReview} not yet reviewed, ${cards.disputed} disputed (${cards.fromClaims} from learning, ${cards.fromFindings} from reviewed documents).${cards.withoutEvidence ? ' '.concat(String(cards.withoutEvidence), ' have no source passage on file, so they are never used as evidence.') : ''}` : 'No knowledge cards yet: nothing has been learned and stored for these subjects.'}
        </Text>}
        {!!data.retest && <Text style={[s.note, { color: colors.textSecondary }]} testID="learning-retest">{data.retest}</Text>}
        <Text style={[s.small, { color: colors.textMuted }]}>Model weights: unchanged. Atlantis has not trained any model. What it learned is stored as claims in a database, which is what the numbers above measure.</Text>
      </View>
      <MistakeReviewSection refreshKey={refreshKey} />
      {allCards && <KnowledgeGraphSection cards={allCards} onReview={onReviewClaim} />}
      {data.conflicts.map((c) => (
        <View key={c.id} style={[s.card, { borderColor: colors.error }]} testID={`conflict-${c.id}`}>
          <Text style={[s.title, { color: colors.text }]}>Two claims disagree</Text>
          <Text style={[s.note, { color: colors.textSecondary }]}>{c.reason}</Text>
          <Text style={[s.note, { color: colors.text }]}>A: {c.a.text}</Text>
          <Text style={[s.note, { color: colors.text }]}>B: {c.b.text}</Text>
          <TouchableOpacity onPress={() => resolve(c)} accessibilityRole="button" accessibilityLabel="Mark conflict resolved"><Text style={{ color: colors.primary }}>Mark as resolved</Text></TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

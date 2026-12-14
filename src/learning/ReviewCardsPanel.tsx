import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { cardsFromReading } from './reviewCards';
import { useReviewCards } from './reviewCardsStore';
import type { Outcome } from './masteryStore';

const NO_CARDS: never[] = [];

const GRADES: Array<{ outcome: Outcome; label: string }> = [
  { outcome: 'correct', label: 'Got it' },
  { outcome: 'partial', label: 'Partly' },
  { outcome: 'wrong', label: 'Missed' },
];

/** Review cards made from a reading. A card shows its question, then the answer, then is graded so spacing decides when it returns. */
export function ReviewCardsPanel({ subjectId, text, topic, canMake = true }: { subjectId: string; text: string; topic: string; /** False where the cards were made elsewhere, like a lesson's deck. */ canMake?: boolean }) {
  const { colors } = useTheme();
  const cards = useReviewCards((s) => s.cards[subjectId] ?? NO_CARDS);
  const addCards = useReviewCards((s) => s.addCards);
  const grade = useReviewCards((s) => s.grade);
  const [status, setStatus] = useState('');
  const [shown, setShown] = useState<string[]>([]);

  const make = () => {
    const made = cardsFromReading(text, topic);
    const added = addCards(subjectId, made);
    setStatus(made.length ? `${added} new ${added === 1 ? 'card' : 'cards'} from this reading.` : 'No sentences long enough to make cards.');
  };

  return (
    <View style={styles.section} testID="review-cards">
      {canMake && <Button title="Make cards" variant="outline" size="small" onPress={make} disabled={!text.trim()} testID="cards-make" />}
      {!!status && <Text style={[styles.note, { color: colors.textSecondary }]} testID="cards-status">{status}</Text>}
      {cards.map((card) => (
        <View key={card.id} style={styles.card} testID={`card-${card.id}`}>
          <Text style={[styles.body, { color: colors.text }]}>{card.question}</Text>
          {shown.includes(card.id) ? (
            <>
              <Text style={[styles.body, { color: colors.primary }]} testID={`card-answer-${card.id}`}>{card.answer}</Text>
              <View style={styles.row}>
                {GRADES.map((g) => (
                  <Button key={g.outcome} title={g.label} variant="outline" size="small" onPress={() => grade(subjectId, card.id, g.outcome)} testID={`card-grade-${g.outcome}-${card.id}`} />
                ))}
              </View>
            </>
          ) : (
            <Button title="Show answer" variant="ghost" size="small" onPress={() => setShown((s) => [...s, card.id])} testID={`card-show-${card.id}`} />
          )}
          {card.grades.length > 0 && <Text style={[styles.note, { color: colors.textMuted }]}>{`Reviewed ${card.grades.length} ${card.grades.length === 1 ? 'time' : 'times'}`}</Text>}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  card: { gap: SPACING.xs, paddingVertical: SPACING.sm },
  body: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
});

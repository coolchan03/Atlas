import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { dueNow, useCards } from './store';

/** Review cards from your documents, meetings and graphs: one due card at a time, show the answer, say whether you knew it. A card you knew comes back later; one you did not comes back now. */
export const ReviewScreen: React.FC = () => {
  const { colors } = useTheme();
  const cards = useCards((s) => s.cards);
  const [shown, setShown] = useState(false);
  const due = dueNow(cards);
  const current = due[0];
  const decks = [...new Set(cards.map((c) => c.deck))];
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const answer = (right: boolean) => { useCards.getState().grade(current.id, right); setShown(false); };
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Review cards" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={meta}>Cards made from your documents, meeting action items and graphs. Make them from My items (Make review cards) or from a recording's action items.</Text>
        {current ? (
          <Card style={styles.gap} testID="review-card">
            <Text style={meta} testID="review-left">{due.length} due · {current.deck}</Text>
            <Text style={text} testID="review-front">{current.front}</Text>
            {shown ? (
              <>
                <Text style={[text, { color: colors.primary }]} testID="review-back">{current.back}</Text>
                <View style={styles.row}>
                  <View style={styles.grow}><Button title="I knew it" onPress={() => answer(true)} testID="review-right" /></View>
                  <View style={styles.grow}><Button title="Not yet" variant="outline" onPress={() => answer(false)} testID="review-wrong" /></View>
                </View>
              </>
            ) : <Button title="Show the answer" variant="outline" onPress={() => setShown(true)} testID="review-show" />}
          </Card>
        ) : (
          <Card testID="review-none"><Text style={text}>{cards.length ? 'Nothing is due right now. Come back later.' : 'No cards yet.'}</Text></Card>
        )}
        {decks.length > 0 && <Text style={text}>Decks</Text>}
        {decks.map((d) => (
          <View key={d} style={styles.row} testID={`review-deck-${d}`}>
            <Text style={[meta, styles.grow]}>{d} · {cards.filter((c) => c.deck === d).length} cards</Text>
            <TouchableOpacity onPress={() => Alert.alert(`Remove ${d}?`, 'Its cards are deleted. The document or meeting itself is not changed.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => useCards.getState().removeDeck(d) }])} accessibilityRole="button" accessibilityLabel={`Remove the deck ${d}`}><Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }}>Remove</Text></TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  gap: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
});

import React from 'react';
import { Text, View } from 'react-native';
import { useThemedStyles } from '../theme';
import type { CultureNote } from './tripCulture';
import { createStyles } from './VacationBasicsScreen.styles';

/** Culture and history notes: each one labelled with its topic. Shared by the trip screen and the language board. */
export const CultureNotes: React.FC<{ notes: CultureNote[]; testID?: string }> = ({ notes, testID }) => {
  const styles = useThemedStyles(createStyles);
  if (notes.length === 0) return null;
  return (
    <View style={styles.section} testID={testID}>
      <Text style={styles.sectionTitle}>Culture and history</Text>
      {notes.map((n) => (
        <View key={`${n.topic}-${n.text}`} style={styles.trip} testID={`culture-${n.topic}`}>
          <Text style={styles.hint}>{n.topic}</Text>
          <Text style={styles.text}>{n.text}</Text>
          {!n.checked && <Text style={styles.hint} testID={`culture-review-${n.topic}`}>Needs a native check</Text>}
        </View>
      ))}
    </View>
  );
};

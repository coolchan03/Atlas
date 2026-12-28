import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme';
import type { CultureNote } from './tripCulture';
import { createStyles as createTextStyles } from './VacationBasicsScreen.styles';
import { createStyles as createTripStyles } from './TripBoardView.styles';

/**
 * The culture and language introduction, shown one note at a time like a short presentation. Each page has its topic as the
 * title, the note, and whether a native speaker has checked it. The last page ends with "Finish", which calls onDone once.
 */
export const CulturePresentation: React.FC<{ notes: CultureNote[]; onDone: () => void }> = ({ notes, onDone }) => {
  const text = useThemedStyles(createTextStyles);
  const styles = useThemedStyles(createTripStyles);
  const [index, setIndex] = useState(0);
  if (notes.length === 0) {
    return (
      <View style={text.section} testID="culture-empty">
        <Text style={text.text}>No culture notes for this trip yet.</Text>
        <TouchableOpacity onPress={onDone} style={styles.button} testID="culture-finish-empty">
          <Text style={styles.buttonText}>Continue</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const note = notes[index];
  const last = index === notes.length - 1;
  return (
    <View style={text.section} testID="culture-presentation">
      <Text style={text.hint} testID="culture-progress">{`${index + 1} of ${notes.length}`}</Text>
      <Text style={text.sectionTitle} testID="culture-title">{note.topic}</Text>
      <Text style={text.text} testID="culture-text">{note.text}</Text>
      {!note.checked && <Text style={text.hint} testID="culture-review">Needs a native check</Text>}
      <View style={styles.navRow}>
        {index > 0 && (
          <TouchableOpacity onPress={() => setIndex(index - 1)} style={styles.button} testID="culture-back">
            <Text style={styles.buttonText}>Back</Text>
          </TouchableOpacity>
        )}
        {last ? (
          <TouchableOpacity onPress={onDone} style={styles.button} testID="culture-finish">
            <Text style={styles.buttonText}>Finish</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={() => setIndex(index + 1)} style={styles.button} testID="culture-next">
            <Text style={styles.buttonText}>Next</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

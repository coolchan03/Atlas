import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import {
  IMPROVE_MODES, IMPROVE_MODE_HINTS, IMPROVE_MODE_LABELS, type ImproveMode,
} from '../../prompts/improvePrompt';
import { useImproveStyles } from './styles';

/** Lets the person choose when the inline Improve prompt shortcut shows: Auto, Always or Menu only. */
export const ImproveModeRow: React.FC<{ mode: ImproveMode; onChange: (mode: ImproveMode) => void }> = ({ mode, onChange }) => {
  const styles = useImproveStyles();
  return (
    <View style={styles.modeFooter} testID="improve-mode-row">
      <Text style={styles.sectionLabel}>Shortcut</Text>
      <View style={styles.chipRow}>
        {IMPROVE_MODES.map((option) => {
          const selected = option === mode;
          return (
            <TouchableOpacity
              key={option}
              testID={`improve-mode-${option}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Improve shortcut: ${IMPROVE_MODE_LABELS[option]}. ${IMPROVE_MODE_HINTS[option]}`}
              onPress={() => onChange(option)}
              style={[styles.chip, selected && styles.chipActive]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextActive]}>{IMPROVE_MODE_LABELS[option]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.hint} testID="improve-mode-hint">{IMPROVE_MODE_HINTS[mode]}</Text>
    </View>
  );
};

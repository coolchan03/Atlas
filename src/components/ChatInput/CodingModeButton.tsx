import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { createStyles } from './styles';

interface CodingModeButtonProps {
  /** Whether a task can be sent now: the composer has text and the chat can take a reply. */
  canSend: boolean;
  /** Starts the coding task with the typed text. */
  onPress: () => void;
}

/** Visible "Coding" button in the composer. Its text is sent as a coding task on the chat's project. */
export const CodingModeButton: React.FC<CodingModeButtonProps> = ({ canSend, onPress }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const tint = canSend ? colors.primary : colors.textMuted;
  return (
    <TouchableOpacity
      testID="coding-mode-button"
      accessibilityRole="button"
      accessibilityLabel="Coding mode"
      disabled={!canSend}
      onPress={onPress}
      style={styles.codingButton}
    >
      <Icon name="code" size={16} color={tint} />
      <Text style={[styles.codingButtonText, { color: tint }]}>Coding</Text>
    </TouchableOpacity>
  );
};

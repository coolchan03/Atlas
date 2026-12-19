import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING , FONT_SIZE } from '../constants';
import { closeupPrompt, type CloseupRequest } from './closeupRequest';

interface Props {
  request: CloseupRequest;
  onTakeSecondPhoto: () => void;
  onSkip: () => void;
}

/** Asks the user to take the second, closer photo the model requested. */
export const CloseupRequestCard: React.FC<Props> = ({ request, onTakeSecondPhoto, onSkip }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card} testID="closeup-request">
      <Text style={styles.text}>{closeupPrompt(request)}</Text>
      <View style={styles.row}>
        <TouchableOpacity onPress={onSkip} testID="closeup-skip" style={styles.button}>
          <Text style={styles.buttonText}>Skip</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onTakeSecondPhoto} testID="closeup-take" style={styles.button}>
          <Text style={styles.buttonText}>Take photo</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { backgroundColor: colors.surface, padding: SPACING.lg, borderRadius: 8, margin: SPACING.lg },
  text: { fontSize: FONT_SIZE.body, color: colors.text },
  row: { flexDirection: 'row' as const, justifyContent: 'flex-end' as const, marginTop: SPACING.md },
  button: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  buttonText: { fontSize: FONT_SIZE.body, color: colors.primary, fontWeight: '400' as const },
});

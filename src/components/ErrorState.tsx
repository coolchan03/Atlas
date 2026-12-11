/**
 * What a screen shows when something failed: the reason in plain words, and the button that tries again, when there is one.
 * Use it instead of a bare red line of text, so every failure looks and reads the same way.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

export interface ErrorStateProps {
  /** What went wrong, in plain words. Say what to do next, not just that it failed. */
  message: string;
  retry?: { label?: string; onPress: () => void; disabled?: boolean };
  testID?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ message, retry, testID }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID={testID} accessibilityRole="alert">
      <Icon name="alert-circle" size={20} color={colors.error} />
      <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
      {retry && (
        <TouchableOpacity onPress={retry.onPress} disabled={retry.disabled} accessibilityRole="button" style={[styles.button, { borderColor: colors.error }]}>
          <Text style={[styles.buttonText, { color: colors.error }]}>{retry.label ?? 'Try again'}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', padding: SPACING.lg, gap: SPACING.sm },
  message: { ...TYPOGRAPHY.body, textAlign: 'center' },
  button: { marginTop: SPACING.sm, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.lg, borderWidth: 1, borderRadius: 4, minHeight: 44, justifyContent: 'center' },
  buttonText: { ...TYPOGRAPHY.label },
});

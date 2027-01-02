/**
 * What a screen shows when it has nothing yet: a short title, one line on what to do next, and optionally the button that does it.
 * Use it wherever a list is empty, so every empty screen tells the person the next step the same way.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';

export interface EmptyStateProps {
  icon: string;
  title: string;
  /** What to do next, in plain words. */
  body: string;
  action?: { label: string; onPress: () => void; disabled?: boolean };
  testID?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, body, action, testID }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID={testID}>
      <Icon name={icon} size={24} color={colors.textMuted} />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>{body}</Text>
      {action && (
        <TouchableOpacity onPress={action.onPress} disabled={action.disabled} accessibilityRole="button" accessibilityLabel={action.label} accessibilityState={{ disabled: !!action.disabled }} style={[styles.button, { borderColor: colors.primary }, action.disabled && styles.buttonDisabled]}>
          <Text style={[styles.buttonText, { color: colors.primary }]}>{action.label}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', padding: SPACING.lg, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h2, textAlign: 'center' },
  body: { ...TYPOGRAPHY.body, textAlign: 'center' },
  button: { marginTop: SPACING.sm, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.lg, borderWidth: 1, borderRadius: 4, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { ...TYPOGRAPHY.bodySmall },
});

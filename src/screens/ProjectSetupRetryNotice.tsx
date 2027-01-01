/** A plain inline notice with Retry setup, shown when a saved project's setup files could not be written. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';

export const ProjectSetupRetryNotice: React.FC<{ state: { error: string } | null; busy: boolean; onRetry: () => void }> = ({ state, busy, onRetry }) => {
  const { colors } = useTheme();
  if (!state) return null;
  return (
    <View style={[styles.box, { borderColor: colors.error, backgroundColor: colors.surface }]} testID="project-setup-error" accessibilityRole="alert">
      <Text style={[styles.text, { color: colors.error }]}>The project was saved, but its setup files could not be written: {state.error}</Text>
      <TouchableOpacity onPress={onRetry} disabled={busy} accessibilityRole="button" accessibilityLabel="Retry project setup" accessibilityState={{ disabled: busy, busy }} testID="project-retry-setup" style={[styles.button, { backgroundColor: colors.primary }]}>
        <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{busy ? 'Retrying setup…' : 'Retry setup'}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm, marginTop: SPACING.lg + SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall, fontSize: FONT_SIZE.small },
  button: { minHeight: SIZES.touchTarget, justifyContent: 'center', borderRadius: 9, padding: SPACING.md },
  buttonText: { textAlign: 'center', ...TYPOGRAPHY.body },
});

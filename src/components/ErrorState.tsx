/**
 * What a screen shows when something failed: the reason in plain words, and the button that tries again, when there is one.
 * Use it instead of a bare red line of text, so every failure looks and reads the same way.
 *
 * Audit H18: pass `category` and `stage` when known (or leave them out to classify the message) to show the error
 * heading and the most useful next step beside the message. Older callers keep the plain message and retry button.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { classifyError, formatStageTrace, type ErrorCategory } from '../design/errorUx';
import { toneColorKey } from '../design/system';

export interface ErrorAction { label: string; onPress: () => void; disabled?: boolean }

export interface ErrorStateProps {
  /** What went wrong, in plain words. Say what to do next, not just that it failed. */
  message: string;
  retry?: { label?: string; onPress: () => void; disabled?: boolean };
  /** Error family; when left out the message wording and status pick one on request. */
  category?: ErrorCategory;
  /** Stage trace, for example "model > tool > save" (string or list). */
  stage?: string | string[];
  /** Longer technical text, shown in smaller type under the message. */
  details?: string;
  /** Force the classified heading and next step even for a plain ErrorState. */
  showGuidance?: boolean;
  /** Extra recovery actions besides Try again. */
  actions?: ErrorAction[];
  testID?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ message, retry, category, stage, details, showGuidance = false, actions = [], testID }) => {
  const { colors } = useTheme();
  const guided = showGuidance || !!category || !!stage;
  const info = classifyError(message, { category });
  const trace = Array.isArray(stage) ? formatStageTrace(stage) : (stage ?? '');
  return (
    <View style={styles.wrap} testID={testID} accessibilityRole="alert">
      <Icon name="alert-circle" size={20} color={colors.error} />
      {guided && <Text style={[styles.category, { color: colors[toneColorKey(info.tone)] }]}>{info.label}</Text>}
      <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
      {guided && <Text style={[styles.hint, { color: colors.textSecondary }]}>{info.recovery}</Text>}
      {!!trace && <Text style={[styles.trace, { color: colors.textMuted }]}>{`Stage: ${trace}`}</Text>}
      {!!details && <Text style={[styles.details, { color: colors.textMuted }]}>{details}</Text>}
      {retry && (
        <TouchableOpacity onPress={retry.onPress} disabled={retry.disabled} accessibilityRole="button" accessibilityLabel={retry.label ?? 'Try again'} accessibilityState={{ disabled: !!retry.disabled }} style={[styles.button, { borderColor: colors.error }, retry.disabled && styles.buttonDisabled]}>
          <Text style={[styles.buttonText, { color: colors.error }]}>{retry.label ?? 'Try again'}</Text>
        </TouchableOpacity>
      )}
      {actions.map((action) => (
        <TouchableOpacity key={action.label} onPress={action.onPress} disabled={action.disabled} accessibilityRole="button" accessibilityLabel={action.label} accessibilityState={{ disabled: !!action.disabled }} style={[styles.button, { borderColor: colors.border }, action.disabled && styles.buttonDisabled]}>
          <Text style={[styles.buttonText, { color: colors.text }]}>{action.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', padding: SPACING.lg, gap: SPACING.sm },
  category: { ...TYPOGRAPHY.label },
  message: { ...TYPOGRAPHY.body, textAlign: 'center' },
  hint: { ...TYPOGRAPHY.bodySmall, textAlign: 'center' },
  trace: { ...TYPOGRAPHY.meta },
  details: { ...TYPOGRAPHY.meta, textAlign: 'center' },
  button: { marginTop: SPACING.sm, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.lg, borderWidth: 1, borderRadius: 4, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { ...TYPOGRAPHY.label },
});

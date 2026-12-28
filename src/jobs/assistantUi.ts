/** Shared styles for the job assistant cards. */
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

export const createAssistantStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.xs },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  body: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  bodySecondary: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  value: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  inputSmall: { ...TYPOGRAPHY.bodySmall, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm },
  limitInput: { minWidth: 70 },
  multi: { minHeight: 84, textAlignVertical: 'top' as const },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, alignItems: 'center' as const },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 16, minHeight: 40, justifyContent: 'center' as const },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { ...TYPOGRAPHY.meta, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.meta, color: colors.background },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  ok: { ...TYPOGRAPHY.bodySmall, color: colors.success },
  divider: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: SPACING.sm, marginTop: SPACING.xs, gap: SPACING.xs },
});

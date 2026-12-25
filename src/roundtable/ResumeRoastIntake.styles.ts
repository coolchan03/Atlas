import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../design/tokens';
import { SIZES } from '../design/tokens';

export const createResumeRoastStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.surface },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  text: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget },
  multi: { minHeight: 96, textAlignVertical: 'top' as const, paddingVertical: SPACING.sm },
  small: { ...TYPOGRAPHY.bodySmall, color: colors.text, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, maxWidth: '100%' as const },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text, flexShrink: 1 },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background, flexShrink: 1 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  gap: { gap: SPACING.xs },
  grow: { flex: 1 },
  check: { ...TYPOGRAPHY.meta },
  pass: { color: colors.success },
  fail: { color: colors.error },
  evidenceRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, minHeight: SIZES.touchTarget },
  remove: { minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});

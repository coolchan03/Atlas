import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';

export const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  scroll: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.h2, color: colors.text, paddingVertical: SPACING.sm },
  intro: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  option: {
    padding: SPACING.md, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: SPACING.xs,
  },
  optionLabel: { ...TYPOGRAPHY.body, color: colors.text },
  optionDetail: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  phrase: { padding: SPACING.md, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: SPACING.xs },
  en: { ...TYPOGRAPHY.label, color: colors.textMuted },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  button: { paddingVertical: SPACING.md, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center' as const, marginTop: SPACING.sm },
  buttonText: { ...TYPOGRAPHY.body, color: colors.background },
  navRow: { flexDirection: 'row' as const, gap: SPACING.sm, marginTop: SPACING.sm },
  ghost: { paddingVertical: SPACING.sm, alignItems: 'center' as const },
  ghostText: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  result: { ...TYPOGRAPHY.h2, color: colors.text },
});

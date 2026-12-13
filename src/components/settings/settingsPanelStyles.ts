import type { ThemeColors, ThemeShadows } from '../../theme';
import { TYPOGRAPHY, SPACING } from '../../constants';

export const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  section: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h2, color: colors.text },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  input: {
    ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, backgroundColor: colors.surface,
  },
  button: { paddingVertical: SPACING.md, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center' as const },
  buttonText: { ...TYPOGRAPHY.body, color: colors.background },
  reply: { ...TYPOGRAPHY.body, color: colors.text, padding: SPACING.md, borderRadius: 10, backgroundColor: colors.surface },
  status: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
});

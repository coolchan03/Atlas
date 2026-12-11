import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';

export const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  backButton: { padding: SPACING.xs },
  title: { ...TYPOGRAPHY.h2, flex: 1, color: colors.text },
  scroll: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  intro: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, paddingVertical: SPACING.md },
  langRow: { gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  modeRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.sm, paddingVertical: SPACING.sm },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  row: {
    flexDirection: 'row' as const, alignItems: 'center' as const, padding: SPACING.md, borderRadius: 10,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  rowMain: { flex: 1, gap: SPACING.xs },
  en: { ...TYPOGRAPHY.label, color: colors.textMuted },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  speaker: { padding: SPACING.sm },
  primaryButton: {
    marginTop: SPACING.md, paddingVertical: SPACING.md, borderRadius: 10, alignItems: 'center' as const, backgroundColor: colors.primary,
  },
  primaryButtonText: { ...TYPOGRAPHY.body, color: colors.background },
  prompt: { ...TYPOGRAPHY.h3, color: colors.text, paddingVertical: SPACING.lg },
  progress: { ...TYPOGRAPHY.label, color: colors.textMuted },
  result: { ...TYPOGRAPHY.h2, color: colors.text, textAlign: 'center' as const, paddingVertical: SPACING.xl },
  tripTitle: { ...TYPOGRAPHY.h2, color: colors.text, paddingTop: SPACING.md },
  section: { gap: SPACING.sm, paddingTop: SPACING.md },
  sectionTitle: { ...TYPOGRAPHY.label, color: colors.textMuted },
  input: {
    ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: 10, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm,
  },
  trip: { padding: SPACING.md, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
});

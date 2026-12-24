import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';

export const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    gap: SPACING.sm,
  },
  backButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  title: { ...TYPOGRAPHY.h2, flex: 1, color: colors.text },
  content: { flex: 1, padding: SPACING.lg, gap: SPACING.md },
  label: { ...TYPOGRAPHY.label, color: colors.textSecondary },
  modeRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
  modeActions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  nameInput: {
    ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: SPACING.md,
  },
  bodyInput: {
    ...TYPOGRAPHY.body, flex: 1, minHeight: 180, color: colors.text, backgroundColor: colors.surface,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: SPACING.md,
    textAlignVertical: 'top' as const,
  },
  meta: { ...TYPOGRAPHY.meta, color: colors.textMuted },
  metaNote: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  centered: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const },
  fullscreenRoot: { flex: 1, backgroundColor: colors.background },
  fullscreenBar: {
    flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm,
    paddingLeft: SPACING.lg, paddingBottom: SPACING.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface,
  },
  fullscreenTitle: { ...TYPOGRAPHY.body, flex: 1, color: colors.text },
  fullscreenExit: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  fullscreenInput: {
    ...TYPOGRAPHY.body, flex: 1, color: colors.text, backgroundColor: colors.surface,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: SPACING.lg,
    marginHorizontal: SPACING.lg, marginTop: SPACING.sm, textAlignVertical: 'top' as const,
  },
  readerWrap: { flex: 1, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
});

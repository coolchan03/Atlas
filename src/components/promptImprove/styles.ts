import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../theme';
import { useThemedStyles } from '../../theme';
import { FONTS, FONT_SIZE, SPACING, TYPOGRAPHY } from '../../constants';
import { scrim } from '../../design/hues';

export const createImproveStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: scrim(0.55), justifyContent: 'flex-end' },
  backdropPress: { flex: 1, justifyContent: 'flex-end' as const },
  scrollView: { flexShrink: 1 },
  sheet: {
    width: '100%', maxWidth: 720, alignSelf: 'center', maxHeight: '88%',
    borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
    paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  headerTitle: { flex: 1, ...TYPOGRAPHY.h3, color: colors.text },
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xs },
  headerButtonText: { ...TYPOGRAPHY.label, color: colors.textSecondary },
  scroll: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.md, gap: SPACING.sm },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  section: { gap: SPACING.xs },
  sectionLabel: { ...TYPOGRAPHY.label, color: colors.textSecondary },
  actionRow: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48,
    paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: 10,
    backgroundColor: colors.background,
  },
  actionText: { flex: 1, ...TYPOGRAPHY.body, color: colors.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.sm,
    borderWidth: 1, borderColor: colors.border, borderRadius: 20, backgroundColor: colors.background,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: `${colors.primary}1F` },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextActive: { color: colors.primary },
  previewBox: {
    gap: SPACING.xs, padding: SPACING.sm, borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.background,
  },
  previewLabel: { ...TYPOGRAPHY.meta, color: colors.textMuted, textTransform: 'uppercase' },
  previewText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  proposedInput: {
    ...TYPOGRAPHY.bodySmall, color: colors.text, minHeight: 80, maxHeight: 180,
    borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm,
    textAlignVertical: 'top', backgroundColor: colors.surface,
  },
  note: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  warning: { ...TYPOGRAPHY.meta, color: colors.warning },
  errorText: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  listItem: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: 2 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  primaryButton: {
    minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.md,
    borderRadius: 10, backgroundColor: colors.primary,
  },
  primaryButtonText: { ...TYPOGRAPHY.label, color: colors.background },
  secondaryButton: {
    minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.md,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background,
  },
  secondaryButtonText: { ...TYPOGRAPHY.label, color: colors.text },
  disabled: { opacity: 0.45 },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, paddingVertical: SPACING.sm },
  statusBody: { flex: 1, gap: SPACING.xs },
  codeInput: {
    minHeight: 72, maxHeight: 150, borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    padding: SPACING.sm, color: colors.text, backgroundColor: colors.background,
    fontFamily: FONTS.mono, fontSize: FONT_SIZE.small, textAlignVertical: 'top',
  },
  modeFooter: {
    gap: SPACING.xs, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.surface,
  },
});

export const useImproveStyles = () => useThemedStyles(createImproveStyles);

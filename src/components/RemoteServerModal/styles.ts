import type { ThemeColors, ThemeShadows } from '../../theme/palettes';
import { FONT_SIZE } from '../../constants';

export function createStyles(colors: ThemeColors, _shadows: ThemeShadows) {
  return {
    container: {
      // No flex: 1 - let content size naturally with enableDynamicSizing
    },
    content: {
      paddingHorizontal: 20,
      paddingVertical: 16,
    },
    label: {
      fontSize: FONT_SIZE.body,
      fontWeight: '400' as const,
      color: colors.textSecondary,
      marginBottom: 6,
      marginTop: 16,
    },
    input: {
      backgroundColor: colors.surfaceLight,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      minHeight: 48,
      fontSize: FONT_SIZE.subtitle,
      color: colors.text,
    },
    inputError: {
      borderWidth: 1,
      borderColor: colors.error,
    },
    errorText: {
      color: colors.error,
      fontSize: FONT_SIZE.small,
      marginTop: 4,
    },
    warningContainer: {
      backgroundColor: colors.errorBackground,
      borderRadius: 8,
      padding: 12,
      marginTop: 12,
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      gap: 8,
    },
    warningText: {
      color: colors.error,
      fontSize: FONT_SIZE.compact,
      flex: 1,
    },
    helperText: {
      fontSize: FONT_SIZE.small,
      color: colors.textMuted,
      marginTop: 4,
    },
    buttonRow: {
      flexDirection: 'row' as const,
      gap: 10,
      marginTop: 16,
    },
    testButton: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: 12,
      minHeight: 48,
      paddingVertical: 14,
      paddingHorizontal: 12,
      alignItems: 'center' as const,
      flexDirection: 'row' as const,
      justifyContent: 'center' as const,
    },
    testButtonDisabled: {
      backgroundColor: colors.surfaceLight,
    },
    testButtonText: {
      color: colors.background,
      fontSize: FONT_SIZE.bodyLarge,
      fontWeight: '400' as const,
    },
    testButtonTextDisabled: {
      color: colors.textMuted,
    },
    saveButton: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: 12,
      minHeight: 48,
      paddingVertical: 14,
      paddingHorizontal: 12,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    saveButtonDisabled: {
      backgroundColor: colors.surfaceLight,
    },
    saveButtonText: {
      color: colors.background,
      fontSize: FONT_SIZE.bodyLarge,
      fontWeight: '400' as const,
    },
    saveButtonTextDisabled: {
      color: colors.textMuted,
    },
    modelList: {
      marginTop: 8,
    },
    modelScroll: {
      maxHeight: 81,
    },
    modelItem: {
      backgroundColor: colors.surfaceLight,
      borderRadius: 6,
      paddingVertical: 4,
      paddingHorizontal: 8,
      marginBottom: 3,
    },
    modelName: {
      fontSize: FONT_SIZE.compact,
      fontWeight: '400' as const,
      color: colors.text,
    },
    statusContainer: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      marginTop: 8,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 8,
    },
    statusDotSuccess: {
      backgroundColor: colors.success,
    },
    statusDotError: {
      backgroundColor: colors.error,
    },
    statusText: {
      fontSize: FONT_SIZE.body,
      color: colors.textSecondary,
    },
    sectionHeader: {
      fontSize: FONT_SIZE.subtitle,
      fontWeight: '400' as const,
      color: colors.text,
      marginTop: 20,
      marginBottom: 8,
    },
    notesInput: {
      minHeight: 80,
      textAlignVertical: 'top' as const,
    },
    keyHelp: {
      gap: 6,
      marginTop: 4,
    },
    keyLink: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 6,
      alignSelf: 'flex-start' as const,
      minHeight: 48,
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    keyLinkText: {
      color: colors.primary,
      fontSize: FONT_SIZE.compact,
      fontWeight: '400' as const,
    },
    apiKeyContainer: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
    },
    apiKeyInput: {
      flex: 1,
      marginRight: 8,
    },
    apiKeyToggle: {
      minWidth: 48,
      minHeight: 48,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: colors.surfaceLight,
      borderRadius: 12,
    },
  };
}

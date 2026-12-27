import type { ThemeColors, ThemeShadows } from '../../theme/palettes';
import { FONT_SIZE } from '../../constants';

export function createStyles(_colors: ThemeColors, _shadows: ThemeShadows) {
  const colors = _colors;
  return {
    container: {
      flex: 1 as const,
    },
    header: {
      flexDirection: 'row' as const,
      justifyContent: 'space-between' as const,
      alignItems: 'center' as const,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      fontSize: FONT_SIZE.subtitle,
      fontWeight: '400' as const,
      color: colors.text,
    },
    subtitle: {
      fontSize: FONT_SIZE.small,
      color: colors.textSecondary,
      marginTop: 4,
    },
    headerSpacer: {
      width: 24,
      height: 24,
    },
    closeButton: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    actionBar: {
      flexDirection: 'row' as const,
      flexWrap: 'wrap' as const,
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      gap: 8,
    },
    actionButton: {
      minWidth: 88,
      minHeight: 44,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      borderRadius: 6,
      gap: 4,
    },
    actionIcon: {
      marginRight: 4,
    },
    actionButtonText: {
      fontSize: FONT_SIZE.compact,
      fontWeight: '400' as const,
      color: colors.primary,
    },
    copyStatusRow: {
      paddingHorizontal: 12,
      paddingBottom: 8,
    },
    copyStatusText: {
      fontSize: FONT_SIZE.small,
      color: colors.textSecondary,
    },
    listContent: {
      paddingHorizontal: 12,
      paddingVertical: 12,
    },
    logEntry: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      paddingVertical: 8,
      paddingHorizontal: 12,
      marginBottom: 8,
      backgroundColor: colors.surface,
      borderRadius: 4,
      gap: 8,
    },
    logTime: {
      fontSize: FONT_SIZE.small,
      color: colors.textSecondary,
      fontFamily: 'monospace',
      minWidth: 80,
    },
    logLevel: {
      fontSize: FONT_SIZE.small,
      fontWeight: '400' as const,
      fontFamily: 'monospace',
      minWidth: 54,
    },
    logMessage: {
      flex: 1 as const,
      fontSize: FONT_SIZE.small,
      fontFamily: 'monospace',
    },
    emptyContainer: {
      flex: 1 as const,
      justifyContent: 'center' as const,
      alignItems: 'center' as const,
    },
    emptyText: {
      fontSize: FONT_SIZE.body,
      color: colors.textSecondary,
    },
  };
}

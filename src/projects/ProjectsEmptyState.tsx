import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AnimatedEntry } from '../components/AnimatedEntry';
import { ShellyArt } from '../assistant/ShellyArt';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';

interface Props {
  showArchived: boolean;
  focusTrigger: number;
  onCreate: () => void;
}

/** The empty list message for current projects or archived projects. */
export const ProjectsEmptyState: React.FC<Props> = ({ showArchived, focusTrigger, onCreate }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.emptyState}>
      <AnimatedEntry index={0} staggerMs={60} trigger={focusTrigger}>
        <View style={styles.emptyIcon}>
          {showArchived ? <Icon name="archive" size={32} color={colors.textMuted} /> : <ShellyArt size={84} variant="planning" testID="shelly-planning-art" />}
        </View>
      </AnimatedEntry>
      <AnimatedEntry index={1} staggerMs={60} trigger={focusTrigger}>
        <Text style={styles.emptyTitle}>{showArchived ? 'No archived projects' : 'No Projects Yet'}</Text>
      </AnimatedEntry>
      <AnimatedEntry index={2} staggerMs={60} trigger={focusTrigger}>
        <Text style={styles.emptyText}>
          {showArchived
            ? 'Projects you archive appear here. Swipe a project left to archive it, or press and hold it.'
            : 'Create a project to organize your chats by topic, like "Spanish Learning" or "Code Review".'}
        </Text>
      </AnimatedEntry>
      {!showArchived && (
        <AnimatedEntry index={3} staggerMs={60} trigger={focusTrigger}>
          <TouchableOpacity style={styles.emptyButton} onPress={onCreate} accessibilityRole="button" accessibilityLabel="Create project">
            <Icon name="plus" size={14} color={colors.primary} />
            <Text style={styles.emptyButtonText}>Create Project</Text>
          </TouchableOpacity>
        </AnimatedEntry>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  emptyState: {
    flex: 1,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.xxl,
  },
  emptyIcon: {
    width: 84,
    height: 84,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginBottom: SPACING.lg,
  },
  emptyTitle: {
    ...TYPOGRAPHY.h2,
    color: colors.text,
    fontWeight: '400' as const,
    marginBottom: SPACING.sm,
  },
  emptyText: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 18,
    marginBottom: SPACING.xl,
  },
  emptyButton: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: 6,
    gap: SPACING.sm,
  },
  emptyButtonText: {
    ...TYPOGRAPHY.body,
    color: colors.primary,
    fontWeight: '400' as const,
  },
});

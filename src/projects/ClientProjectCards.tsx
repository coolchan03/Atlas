/**
 * The small client-project pieces shared by the project page and the project form: an action to add a client folder
 * inside a Business project, a banner on a client folder that opens its business folder, and the banner at the top of
 * the prefilled client form. Presentational only; navigation and saving belong to the screens.
 */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { ClientParentLike } from '../business/clientProject';

interface SectionProps {
  project: { id: string; kind?: string; parentId?: string } | null | undefined;
  getProject: (id: string) => { id: string; kind?: string; name?: string } | undefined;
  onNewClient: (parentId: string) => void;
  onOpenFolder: (projectId: string) => void;
}

/** On a Business project page: the New client project action, or on a client folder a banner that opens its parent business. */
export const ClientProjectSection: React.FC<SectionProps> = ({ project, getProject, onNewClient, onOpenFolder }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  if (project?.kind !== 'business') return null;
  const parent = project.parentId ? getProject(project.parentId) : undefined;
  if (parent?.kind === 'business') {
    return (
      <TouchableOpacity
        onPress={() => onOpenFolder(parent.id)}
        style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}
        accessibilityRole="button"
        accessibilityLabel={`Client project inside ${parent.name || 'the business folder'}. Open the business folder`}
        testID="client-project-banner"
      >
        <Icon name="briefcase" size={20} color={colors.primary} />
        <View style={styles.body}>
          <Text style={[styles.title, { color: colors.text }]}>Client project inside {parent.name || 'your business folder'}</Text>
          <Text style={[styles.detail, { color: colors.textSecondary }]}>This folder holds one client. The business folder keeps the overview; its sharing rules apply.</Text>
        </View>
        <Icon name="chevron-right" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      onPress={() => onNewClient(project.id)}
      style={[styles.card, styles.primaryCard, { borderColor: colors.primary, backgroundColor: colors.surface }]}
      accessibilityRole="button"
      accessibilityLabel="New client project inside this business"
      testID="project-new-client"
    >
      <Icon name="user-plus" size={20} color={colors.primary} />
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.text }]}>New client project</Text>
        <Text style={[styles.detail, { color: colors.textSecondary }]}>Add a separate sub-project folder for one client inside this business</Text>
      </View>
      <Icon name="chevron-right" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
};

/** At the top of the project form when it opened as a new client project inside a business folder. */
export const ClientProjectFormBanner: React.FC<{ enabled: boolean; parent?: ClientParentLike | null }> = ({ enabled, parent }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  if (!enabled) return null;
  const parentName = parent?.name || 'your business folder';
  return (
    <View style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="client-project-banner">
      <View style={styles.head}>
        <Icon name="briefcase" size={16} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>Client folder inside {parentName}</Text>
      </View>
      <Text style={[styles.detail, { color: colors.textSecondary }]}>
        This creates a separate client project inside your business folder. The Business Profile and your business folder are the reference. Parent folder sharing rules apply.
      </Text>
      {parent?.kind === 'business' ? null : (
        <Text style={[styles.detail, { color: colors.warning }]} testID="client-project-parent-missing">
          The business folder was not found. Open your Business project and add the client from there.
        </Text>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  card: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md, marginHorizontal: SPACING.lg, marginTop: SPACING.sm, padding: SPACING.md, borderRadius: 12, borderWidth: 1 },
  primaryCard: { borderWidth: 1 },
  body: { flex: 1 },
  title: { ...TYPOGRAPHY.body, color: colors.text },
  detail: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  banner: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, marginTop: SPACING.sm, marginBottom: SPACING.sm, gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
});

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useProjectStore } from '../stores/projectStore';
import { childrenOf, folderCounts, projectPath } from '../stores/projectTree';
import { projectIconName } from '../projects/projectIcons';

/**
 * On a project's page: the full folder trail (root folder down to here, each step opens it), whether documents are
 * shared, the projects directly inside it with their nested counts, and a button to put a new project inside it.
 * Every project in a multi-level folder tree is reachable by tapping, even when the Projects list has the folder closed.
 */
export const FolderContents: React.FC<{
  projectId: string; onOpen: (id: string) => void; onNew: (parentId: string) => void;
  /** Adds a client project inside a Business project. Offered only when the project is a Business project. */
  onNewClient?: (parentId: string) => void;
}> = ({ projectId, onOpen, onNew, onNewClient }) => {
  const { colors } = useTheme();
  const projects = useProjectStore((s) => s.projects);
  const inside = childrenOf(projects, projectId);
  const project = projects.find((p) => p.id === projectId);
  const parent = projects.find((p) => p.id === project?.parentId);
  const isBusiness = project?.kind === 'business';
  const parentShares = parent?.shareDocumentsWithChildren !== false;
  const sharesWithParent = !!parent && project?.shareContentWithParent !== false;
  const trail = projectPath(projects, projectId).slice(0, -1);
  return (
    <View style={styles.box} testID="folder-contents">
      {trail.length > 0 && (
        <View style={styles.crumbs} testID="folder-breadcrumb">
          {trail.map((p, index) => (
            <React.Fragment key={p.id}>
              {index > 0 && <Icon name="chevron-right" size={12} color={colors.textMuted} />}
              <TouchableOpacity onPress={() => onOpen(p.id)} style={styles.crumbLink} accessibilityRole="button" accessibilityLabel={index === trail.length - 1 ? `Open parent folder ${p.name}` : `Open folder ${p.name}`} testID={index === trail.length - 1 ? 'folder-parent' : `folder-crumb-${p.id}`}>
                <Text style={[styles.crumb, { color: colors.primary }]} numberOfLines={1}>{p.name}</Text>
              </TouchableOpacity>
            </React.Fragment>
          ))}
          <Icon name="chevron-right" size={12} color={colors.textMuted} />
          <Text style={[styles.crumb, { color: colors.text }]} numberOfLines={1}>{project?.name ?? 'This project'}</Text>
        </View>
      )}
      {!!parent && (
        <Text style={{ color: colors.textMuted }} testID="folder-sharing-note">
          Top folder <Text style={{ color: colors.primary }}>{parent.name}</Text>{parentShares ? ' shares its documents with this project.' : ' does not share its documents with this project.'}{' '}
          {sharesWithParent ? 'This project shares its files and chats with the parent folder.' : 'This project keeps its files and chats out of parent folder actions.'}
        </Text>
      )}
      {isBusiness && !!onNewClient && (
        <>
          <Text style={[styles.note, { color: colors.textSecondary }]} testID="business-client-folder-note">
            Client projects live inside this business folder as separate sub-projects. Add one below; parent folder sharing rules apply.
          </Text>
          {inside.length > 0 && inside.some((p) => p.kind === 'business') && (
            <Text style={[styles.head, { color: colors.textSecondary }]} testID="business-client-list-label" accessibilityRole="header">{`Client projects and folders (${inside.filter((p) => p.kind === 'business').length})`}</Text>
          )}
        </>
      )}
      {inside.length > 0 && <Text style={[styles.head, { color: colors.textSecondary }]} accessibilityRole="header">{`Inside this project (${inside.length})`}</Text>}
      {inside.map((p) => {
        const counts = folderCounts(projects, p.id);
        const childIcon = projectIconName(p, counts.children > 0) ?? 'file-text';
        return (
          <TouchableOpacity key={p.id} onPress={() => onOpen(p.id)} style={styles.row} accessibilityRole="button"
            accessibilityLabel={counts.descendants > 0 ? `${p.name}, folder with ${counts.descendants} inside` : p.name} testID={`folder-child-${p.id}`}>
            <Icon name={childIcon} size={16} color={colors.primary} />
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{p.name}</Text>
            {counts.descendants > 0 && <Text style={[styles.count, { color: colors.textMuted }]}>{`${counts.descendants} inside`}</Text>}
            <Icon name="chevron-right" size={14} color={colors.textMuted} />
          </TouchableOpacity>
        );
      })}
      {isBusiness && !!onNewClient && (
        <TouchableOpacity onPress={() => onNewClient(projectId)} style={[styles.clientAction, { borderColor: colors.primary }]} accessibilityRole="button" accessibilityLabel="New client project inside this business" testID="folder-new-client">
          <Icon name="user-plus" size={16} color={colors.primary} />
          <Text style={[styles.clientActionText, { color: colors.primary }]}>New client project</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity onPress={() => onNew(projectId)} style={styles.newLink} accessibilityRole="button" accessibilityLabel="New project inside this project" testID="folder-new-inside">
        <Text style={{ color: colors.primary }}>New project inside this one</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  head: { ...TYPOGRAPHY.bodySmall },
  crumbs: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.xs },
  crumbLink: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
  crumb: { ...TYPOGRAPHY.bodySmall, maxWidth: 180 },
  count: { ...TYPOGRAPHY.bodySmall },
  name: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: SIZES.touchTarget + 4, paddingVertical: SPACING.xs },
  newLink: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
  note: { ...TYPOGRAPHY.bodySmall },
  clientAction: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, alignSelf: 'flex-start' as const, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: 8, borderWidth: 1 },
  clientActionText: { ...TYPOGRAPHY.bodySmall },
});

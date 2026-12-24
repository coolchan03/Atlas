import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES } from '../design/tokens';
import type { Project } from '../types';

/** What a sideways swipe on a project or folder reveals: archive or unarchive, and delete. */
export function ProjectSwipeActions({ project, onArchive, onDelete }: {
  project: Project;
  onArchive: (project: Project) => void;
  onDelete: (project: Project) => void;
}) {
  const { colors } = useTheme();
  const archiveLabel = project.isArchived ? 'Unarchive' : 'Archive';
  return (
    <View style={styles.row}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${archiveLabel} ${project.name}`}
        testID={`swipe-project-archive-${project.id}`}
        style={[styles.button, { backgroundColor: colors.surfaceLight }]}
        onPress={() => onArchive(project)}
      >
        <Icon name={project.isArchived ? 'inbox' : 'archive'} size={18} color={colors.text} />
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Delete ${project.name}`}
        testID={`swipe-project-delete-${project.id}`}
        style={[styles.button, { backgroundColor: colors.error }]}
        onPress={() => onDelete(project)}
      >
        <Icon name="trash-2" size={18} color={colors.background} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  button: { minWidth: SIZES.touchTarget + 16, alignItems: 'center', justifyContent: 'center', borderRadius: 10, marginLeft: 8, marginBottom: 16 },
});

import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { AppSheet } from './AppSheet';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING, FONT_SIZE } from '../constants';
import { Project } from '../types';
import { isProtectedProjectUnlocked } from '../stores/protectedProjectStorage';
import { projectType } from '../projects/projectTypes';
import { projectIconName } from '../projects/projectIcons';


/** A protected project accepts chats only while it is unlocked. */
const isLockedProject = (p: { id: string; pinVerifier?: string }) => !!p.pinVerifier && !isProtectedProjectUnlocked(p.id);

interface ProjectSelectorSheetProps {
  visible: boolean;
  onClose: () => void;
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (project: Project | null) => void;
}

export const ProjectSelectorSheet: React.FC<ProjectSelectorSheetProps> = ({
  visible,
  onClose,
  projects,
  activeProject,
  onSelectProject,
}) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();

  const handleSelect = (project: Project | null) => {
    onSelectProject(project);
    onClose();
  };

  return (
    <AppSheet
      visible={visible}
      onClose={onClose}
      snapPoints={['45%']}
      title="Select Project"
    >
      <ScrollView style={styles.projectList}>
        {/* Default option */}
        <TouchableOpacity
          style={[
            styles.projectOption,
            !activeProject && styles.projectOptionSelected,
          ]}
          onPress={() => handleSelect(null)} accessibilityLabel="Use default project">
          <View style={styles.projectOptionIcon}>
            <Icon name="folder" size={19} color={colors.primary} testID="project-icon-default" />
          </View>
          <View style={styles.projectOptionInfo}>
            <Text style={styles.projectOptionName}>Default</Text>
            <Text style={styles.projectOptionDesc} numberOfLines={1}>
              Use default system prompt from settings
            </Text>
          </View>
          {!activeProject && (
            <Icon name="check" size={18} color={colors.primary} testID="project-check-default" />
          )}
        </TouchableOpacity>

        {projects.map((project) => (
          <TouchableOpacity
            key={project.id}
            disabled={isLockedProject(project)}
            style={[
              styles.projectOption,
              activeProject?.id === project.id && styles.projectOptionSelected,
              isLockedProject(project) && styles.projectOptionLocked,
            ]}
            onPress={() => handleSelect(project)} accessibilityLabel={`${project.name}${isLockedProject(project) ? ", locked" : ""}`}>
            <View style={styles.projectOptionIcon}>
              <Icon name={projectIconName(project, !!project.githubFolder) ?? projectType(project.kind).icon} size={19} color={colors.primary} testID={`project-icon-${project.id}`} />
            </View>
            <View style={styles.projectOptionInfo}>
              <Text style={styles.projectOptionName}>{project.name}</Text>
              <Text style={styles.projectOptionDesc} numberOfLines={1}>
                {!project.pinVerifier ? project.description
                  : isLockedProject(project) ? 'Protected project · unlock it to add chats'
                    : 'Protected project · this chat will be encrypted with its PIN'}
              </Text>
            </View>
            {activeProject?.id === project.id && (
              <Icon name="check" size={18} color={colors.primary} testID={`project-check-${project.id}`} />
            )}
          </TouchableOpacity>
        ))}
      </ScrollView>
    </AppSheet>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  projectList: {
    padding: 16,
  },
  projectOption: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    padding: 14,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: colors.surface,
  },
  projectOptionSelected: {
    backgroundColor: `${colors.primary  }20`,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  projectOptionLocked: {
    opacity: 0.45,
  },
  projectOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: `${colors.primary  }30`,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: 12,
  },
  projectOptionIconText: {
    ...TYPOGRAPHY.h2,
    fontWeight: '400' as const,
    color: colors.primary,
  },
  projectOptionInfo: {
    flex: 1,
  },
  projectOptionName: {
    ...TYPOGRAPHY.h2,
    fontWeight: '400' as const,
    color: colors.text,
  },
  projectOptionDesc: {
    ...TYPOGRAPHY.h3,
    color: colors.textSecondary,
    marginTop: 2,
  },
  projectCheckmark: {
    ...TYPOGRAPHY.h1,
    fontSize: FONT_SIZE.title,
    color: colors.primary,
    fontWeight: '400' as const,
    marginLeft: SPACING.sm,
  },
});

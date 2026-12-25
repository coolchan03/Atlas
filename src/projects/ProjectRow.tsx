import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import Icon from 'react-native-vector-icons/Feather';
import { AnimatedListItem } from '../components/AnimatedListItem';
import { SPACING } from '../constants';
import type { ThemeColors } from '../theme';
import type { Project } from '../types';
import type { Row } from '../stores/projectTree';
import { projectIconName } from './projectIcons';
import { ProjectSwipeActions } from './ProjectSwipeActions';

interface Props {
  row: Row<Project>;
  index: number;
  chatCount: number;
  inside: number;
  pathText?: string;
  selected: boolean;
  focusTrigger: number;
  colors: ThemeColors;
  styles: Record<string, any>;
  onPress: (p: Project) => void;
  onLongPress: (p: Project) => void;
  onPin: (p: Project) => void;
  onArchive: (p: Project) => void;
  onDelete: (p: Project) => void;
  onToggleFolder: (id: string) => void;
}

/** One project or folder row in the Projects list, with swipe archive/delete, icon and pin controls. */
export const ProjectRow: React.FC<Props> = ({
  row, index, chatCount, inside, pathText, selected, focusTrigger, colors, styles,
  onPress, onLongPress, onPin, onArchive, onDelete, onToggleFolder,
}) => {
  const item = row.project;
  const iconName = projectIconName(item, row.folder);
  const where = pathText ? `, in ${pathText}` : '';
  return (
    <Swipeable
      renderRightActions={() => <ProjectSwipeActions project={item} onArchive={onArchive} onDelete={onDelete} />}
      overshootRight={false}
      containerStyle={styles.swipeableContainer}
    >
      <AnimatedListItem
        index={index}
        trigger={focusTrigger}
        style={[styles.projectItem, { marginLeft: Math.min(row.depth, 3) * SPACING.md }, selected && styles.projectItemSelected]}
        onPress={() => onPress(item)}
        onLongPress={() => onLongPress(item)}
        accessibilityRole="button"
        accessibilityLabel={item.pinVerifier ? 'Locked project' : `${item.name}${where}, ${chatCount} chats`}
        testID={`project-row-${item.id}`}
      >
        <View style={styles.projectIcon}>
          {iconName ? (
            <Icon name={iconName} size={15} color={item.pinVerifier ? colors.textMuted : colors.primary} testID={`project-icon-${item.id}`} />
          ) : (
            <Text style={styles.projectIconText}>{item.name.charAt(0).toUpperCase()}</Text>
          )}
        </View>
        <View style={styles.projectContent}>
          <View style={styles.projectNameRow}>
            <Text style={styles.projectName} numberOfLines={1}>{item.pinVerifier ? 'Locked project' : item.name}</Text>
            {row.folder && <Icon name={row.open ? 'folder-minus' : 'folder-plus'} size={12} color={colors.textMuted} />}
            {!item.pinVerifier && (
              <View style={styles.chatCountTag}>
                <Icon name="message-circle" size={8} color={colors.textMuted} />
                <Text style={styles.chatCountText}>{chatCount}</Text>
              </View>
            )}
          </View>
          {item.description && !item.pinVerifier ? (
            <Text style={styles.projectDescription} numberOfLines={1}>{item.description}</Text>
          ) : null}
          {pathText ? (
            <Text style={styles.projectPath} numberOfLines={1} testID={`project-path-${item.id}`}>{pathText}</Text>
          ) : null}
        </View>
        <TouchableOpacity accessibilityLabel={item.isPinned ? 'Unpin project' : 'Pin project'} accessibilityRole="button"
          testID={`pin-project-${item.id}`} style={styles.pinButton} hitSlop={6} onPress={() => onPin(item)}>
          <Icon name="star" size={16} color={item.isPinned ? colors.primary : colors.textMuted} />
        </TouchableOpacity>
        {row.folder ? (
          <TouchableOpacity onPress={() => onToggleFolder(item.id)} hitSlop={6} accessibilityRole="button" style={styles.folderToggle}
            accessibilityLabel={`${row.open ? 'Hide' : 'Show'} what is inside ${item.name} (${inside} inside)`} testID={`toggle-folder-${item.id}`}>
            <Icon name={row.open ? 'chevron-down' : 'chevron-right'} size={14} color={colors.textMuted} />
          </TouchableOpacity>
        ) : <Icon name="chevron-right" size={14} color={colors.textMuted} />}
      </AnimatedListItem>
    </Swipeable>
  );
};

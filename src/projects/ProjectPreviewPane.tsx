/**
 * The right-hand pane of the Projects screen on wide windows (Windows, tablets). A click on a project shows it here: what it is
 * for, its instructions and its latest chats, with buttons to open the project or a chat. Phones open the project straight away.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import type { Conversation, Project } from '../types';
import { projectIconName } from './projectIcons';

const MAX_CHATS = 10;

/** The project's chats, newest first, at most MAX_CHATS. */
export function latestChats(conversations: Conversation[], projectId: string): Conversation[] {
  return conversations
    .filter((c) => c.projectId === projectId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_CHATS);
}

interface Props {
  project: Project | null;
  conversations: Conversation[];
  onOpenProject: (project: Project) => void;
  onOpenChat: (conversationId: string) => void;
}

export const ProjectPreviewPane: React.FC<Props> = ({ project, conversations, onOpenProject, onOpenChat }) => {
  const { colors } = useTheme();
  const pane = [styles.pane, { borderColor: colors.border, backgroundColor: colors.surface }];
  if (!project) {
    return (
      <View style={[pane, styles.empty]} testID="project-preview-empty">
        <Icon name="folder" size={20} color={colors.textMuted} />
        <Text style={[styles.meta, { color: colors.textMuted }]}>Click a project to see it here.</Text>
      </View>
    );
  }
  const locked = !!project.pinVerifier;
  const chats = locked ? [] : latestChats(conversations, project.id);
  return (
    <ScrollView style={pane} contentContainerStyle={styles.body} testID="project-preview">
      <View style={styles.titleRow}>
        {(() => { const icon = projectIconName(project, !!project.githubFolder); return icon ? <Icon name={icon} size={18} color={colors.primary} /> : null; })()}
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{locked ? 'Locked project' : project.name}</Text>
      </View>
      {locked ? <Text style={[styles.meta, { color: colors.textMuted }]}>Open it and enter its PIN to see what is inside.</Text> : null}
      {!locked && project.description ? <Text style={[styles.text, { color: colors.textSecondary }]}>{project.description}</Text> : null}
      {!locked && project.systemPrompt ? (
        <>
          <Text style={[styles.label, { color: colors.textMuted }]}>Instructions</Text>
          <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={6}>{project.systemPrompt}</Text>
        </>
      ) : null}
      <View style={styles.row}>
        <Button title="Open project" size="small" onPress={() => onOpenProject(project)} testID="project-preview-open" />
      </View>
      {!locked && (
        <>
          <Text style={[styles.label, { color: colors.textMuted }]}>{chats.length ? 'Latest chats' : 'No chats yet'}</Text>
          {chats.map((c) => (
            <TouchableOpacity key={c.id} style={[styles.chat, { borderColor: colors.border }]} onPress={() => onOpenChat(c.id)} testID={`project-preview-chat-${c.id}`}>
              <Icon name="message-circle" size={14} color={colors.textMuted} />
              <Text style={[styles.text, styles.grow, { color: colors.text }]} numberOfLines={1}>{c.title || 'Untitled chat'}</Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>{c.updatedAt.slice(0, 10)}</Text>
            </TouchableOpacity>
          ))}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  pane: { flex: 1, borderWidth: 1, borderRadius: 12, marginLeft: SPACING.md, marginVertical: SPACING.lg },
  empty: { alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, padding: SPACING.lg },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  label: { ...TYPOGRAPHY.meta, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  chat: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1 },
});

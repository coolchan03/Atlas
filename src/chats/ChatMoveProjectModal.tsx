import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { scrim } from '../design/hues';
import { isProtectedProjectUnlocked } from '../stores/protectedProjectStorage';
import type { Conversation, Project } from '../types';

interface Props {
  chat: Conversation | null;
  projects: Project[];
  onSelect: (projectId: string | null) => void;
  onClose: () => void;
}

/** Project picker for moving one chat. Locked projects stay hidden until unlocked; private chats cannot use it. */
export function ChatMoveProjectModal({ chat, projects, onSelect, onClose }: Props) {
  const { colors } = useTheme();
  const visible = !!chat;
  const currentProjectId = chat?.projectId;
  // Stay safe while closed or when a caller has no project list yet; no project rows are needed until a chat is picked.
  const available = chat && Array.isArray(projects) ? projects.filter((p) => !p.pinVerifier || isProtectedProjectUnlocked(p.id)) : [];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.box, { backgroundColor: colors.surface }]} accessibilityViewIsModal testID="chat-move-dialog">
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Move chat to project</Text>
          <Text style={{ color: colors.textSecondary }}>Choose a project for this chat. Its messages move with it; no copy is made.</Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.list} testID="chat-move-project-list">
            {currentProjectId ? (
              <TouchableOpacity testID="chat-move-project-none" accessibilityRole="button" accessibilityLabel="Remove from project"
                onPress={() => onSelect(null)} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Icon name="x" size={18} color={colors.textSecondary} />
                <Text style={[styles.rowText, { color: colors.text }]}>No project (remove from project)</Text>
              </TouchableOpacity>
            ) : null}
            {available.map((p) => {
              const current = currentProjectId === p.id;
              return (
                <TouchableOpacity key={p.id} testID={`chat-move-project-${p.id}`} accessibilityRole="button"
                  accessibilityLabel={`Move to ${p.name}${current ? ' (current project)' : ''}`} accessibilityState={{ selected: current }}
                  onPress={() => onSelect(p.id)}
                  style={[styles.row, { borderColor: current ? colors.primary : colors.border, backgroundColor: colors.surface }]}>
                  <Icon name={current ? 'check-circle' : 'folder'} size={18} color={current ? colors.primary : colors.textSecondary} />
                  <Text style={[styles.rowText, { color: current ? colors.primary : colors.text }]} numberOfLines={1}>{p.name}</Text>
                </TouchableOpacity>
              );
            })}
            {!available.length ? <Text style={{ color: colors.textMuted }}>No projects yet. Create one in Projects first.</Text> : null}
          </ScrollView>
          <View style={styles.buttons}>
            <TouchableOpacity onPress={onClose} style={styles.button} accessibilityRole="button" accessibilityLabel="Cancel" testID="chat-move-cancel">
              <Text style={{ color: colors.text }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: SPACING.xl, backgroundColor: scrim(0.55) },
  box: { padding: SPACING.lg, borderRadius: 14, gap: SPACING.md },
  title: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  scroll: { maxHeight: 320 },
  list: { gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderWidth: 1, borderRadius: 8 },
  rowText: { ...TYPOGRAPHY.body, flex: 1 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: SPACING.sm },
  button: { minWidth: 64, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.sm },
});

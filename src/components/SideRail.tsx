import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useWideLayout } from '../hooks/useWideLayout';
import { useChatStore } from '../stores';
import { useChatPrefs, useVaultSession, visibleConversations } from '../atlasTools/chatPrefs';

const RAIL_WIDTH = 240;
const RECENT_LIMIT = 12;

interface Props {
  onNewChat: () => void;
  onOpenChat: (conversationId: string) => void;
  onOpenProjects: () => void;
  /** Optional: when given, a coding mode button is shown. */
  onCodingMode?: () => void;
  /** Optional: when given, an Agent mode button is shown. */
  onAgentMode?: () => void;
  /** Optional width in points (the Windows app lets the person drag it). */
  width?: number;
  /** Optional wrapper for each recent chat, such as a right-click menu in the Windows app. */
  wrapChat?: (conversationId: string, row: React.ReactElement) => React.ReactNode;
  /** Optional: shown under the buttons, above the recent chats (the Windows app's folded Tools list). */
  extra?: React.ReactNode;
  /** Optional: shown at the foot of the rail (the Windows app's row of places). */
  footer?: React.ReactNode;
  /** Inside the Windows app's sidebar, which already has the destinations and its own frame: no border, width or Projects row. */
  embedded?: boolean;
}

/** Left rail for wide screens: new chat, projects, coding mode, and the most recent chats. Renders nothing on phones. */
export const SideRail: React.FC<Props> = ({ onNewChat, onOpenChat, onOpenProjects, onCodingMode, onAgentMode, width, wrapChat, extra, footer, embedded = false }) => {
  const { colors } = useTheme();
  const { isWide } = useWideLayout();
  const conversations = useChatStore((s) => s.conversations);
  const hideLocked = useChatPrefs((s) => s.hideLockedChats);
  const vaultOpen = useVaultSession((s) => s.open);

  if (!isWide && !embedded) return null;

  const recent = [...visibleConversations(conversations, hideLocked, vaultOpen)]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, RECENT_LIMIT);

  return (
    <View style={embedded ? styles.embedded : [styles.rail, width ? { width } : null, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="side-rail">
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="New chat" onPress={onNewChat} style={styles.item} testID="side-rail-new-chat">
        <Icon name="plus" size={16} color={colors.primary} />
        <Text style={[styles.itemText, { color: colors.text }]}>New chat</Text>
      </TouchableOpacity>
      {embedded ? null : (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Projects" onPress={onOpenProjects} style={styles.item} testID="side-rail-projects">
          <Icon name="folder" size={16} color={colors.textSecondary} />
          <Text style={[styles.itemText, { color: colors.text }]}>Projects</Text>
        </TouchableOpacity>
      )}
      {onCodingMode ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Coding mode" onPress={onCodingMode} style={styles.item} testID="side-rail-coding">
          <Icon name="code" size={16} color={colors.textSecondary} />
          <Text style={[styles.itemText, { color: colors.text }]}>Coding mode</Text>
        </TouchableOpacity>
      ) : null}
      {onAgentMode ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Agent mode" onPress={onAgentMode} style={styles.item} testID="side-rail-agent">
          <Icon name="cpu" size={16} color={colors.textSecondary} />
          <Text style={[styles.itemText, { color: colors.text }]}>Agent mode</Text>
        </TouchableOpacity>
      ) : null}
      {extra}
      <Text accessibilityRole="header" style={[styles.label, { color: colors.textMuted }]}>Recent chats</Text>
      <ScrollView style={styles.recent}>
        {recent.map((c) => {
          const row = (
            <TouchableOpacity key={c.id} accessibilityRole="button" accessibilityLabel={`Open chat ${c.title}`} accessibilityHint="Opens this chat" onPress={() => onOpenChat(c.id)} style={styles.item} testID={`side-rail-chat-${c.id}`}>
              <Text style={[styles.itemText, { color: colors.text }]} numberOfLines={1}>{c.title}</Text>
            </TouchableOpacity>
          );
          return wrapChat ? <React.Fragment key={c.id}>{wrapChat(c.id, row)}</React.Fragment> : row;
        })}
      </ScrollView>
      {footer}
    </View>
  );
};

const styles = StyleSheet.create({
  rail: { width: RAIL_WIDTH, borderRightWidth: 1, paddingVertical: SPACING.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: SIZES.touchTarget },
  itemText: { ...TYPOGRAPHY.body, flexShrink: 1 },
  label: { ...TYPOGRAPHY.meta, paddingHorizontal: SPACING.md, paddingTop: SPACING.md },
  recent: { flex: 1 },
  embedded: { flex: 1 },
});

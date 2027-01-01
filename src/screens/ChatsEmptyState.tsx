import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AttachStep } from 'react-native-spotlight-tour';
import { AnimatedEntry } from '../components/AnimatedEntry';
import { AnimatedListItem } from '../components/AnimatedListItem';

export interface ChatsEmptyStateProps {
  showArchived: boolean;
  searching: boolean;
  hasModels: boolean;
  focusTrigger: number;
  styles: any;
  colors: any;
  onNewChat: () => void;
  onClearSearch: () => void;
  onReturnToChats: () => void;
}

/**
 * Shown when the list has no rows: a hint for the current view and one action that fits it.
 * An empty ordinary list gets one inline New chat action; an empty search gets Clear search; an empty archive gets
 * Return to chats. The inline New chat action carries onboarding steps 2 and 14, so the tour still has a target on a
 * new install when no floating button is shown.
 */
export function ChatsEmptyState({ showArchived, searching, hasModels, focusTrigger, styles, colors, onNewChat, onClearSearch, onReturnToChats }: ChatsEmptyStateProps) {
  const title = searching ? 'No matching chats' : showArchived ? 'No archived chats' : 'No Chats Yet';
  let hint = 'Download a model from the Models tab to start chatting.';
  if (searching) hint = 'No matching chats or projects.';
  else if (showArchived) hint = 'Chats you archive appear here.';
  else if (hasModels) hint = 'Start a new conversation to begin chatting with your local AI.';
  const icon = searching ? 'search' : showArchived ? 'archive' : 'message-circle';
  const action = searching ? (
    <AnimatedListItem index={3} staggerMs={60} trigger={focusTrigger} hapticType="impactLight" style={styles.emptyButton} onPress={onClearSearch}
      accessibilityLabel="Clear search" testID="clear-chat-search">
      <Icon name="x" size={18} color={colors.primary} />
      <Text style={styles.emptyButtonText}>Clear search</Text>
    </AnimatedListItem>
  ) : showArchived ? (
    <AnimatedListItem index={3} staggerMs={60} trigger={focusTrigger} hapticType="impactLight" style={styles.emptyButton} onPress={onReturnToChats}
      accessibilityLabel="Return to chats" testID="return-to-chats">
      <Icon name="inbox" size={18} color={colors.primary} />
      <Text style={styles.emptyButtonText}>Return to chats</Text>
    </AnimatedListItem>
  ) : (
    <AttachStep index={[2, 14]}>
      <AnimatedListItem index={3} staggerMs={60} trigger={focusTrigger} hapticType="impactLight" style={styles.emptyButton} onPress={onNewChat}
        accessibilityLabel="New chat" testID="empty-new-chat">
        <Icon name="plus" size={18} color={colors.primary} />
        <Text style={styles.emptyButtonText}>New Chat</Text>
      </AnimatedListItem>
    </AttachStep>
  );
  return (
    <ScrollView style={staticStyles.fill} contentContainerStyle={styles.emptyState} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <AnimatedEntry index={0} staggerMs={60} trigger={focusTrigger}>
        <View style={styles.emptyIcon}>
          <Icon name={icon} size={32} color={colors.textMuted} />
        </View>
      </AnimatedEntry>
      <AnimatedEntry index={1} staggerMs={60} trigger={focusTrigger}>
        <Text style={styles.emptyTitle} accessibilityRole="header">{title}</Text>
      </AnimatedEntry>
      <AnimatedEntry index={2} staggerMs={60} trigger={focusTrigger}>
        <Text style={styles.emptyText}>{hint}</Text>
      </AnimatedEntry>
      {action}
    </ScrollView>
  );
}

const staticStyles = StyleSheet.create({
  fill: { flex: 1 },
});

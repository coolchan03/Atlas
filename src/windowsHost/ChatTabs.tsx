import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useChatStore } from '../stores';
import { navigationRef } from '../utils/navigationRef';
import { useDesktopLayout, withoutTab } from './desktopLayout';
import { ContextMenu } from './ContextMenu';

const TAB_WIDTH = 180;

const openChat = (conversationId?: string): void => {
  if (navigationRef.isReady()) navigationRef.navigate('Chat', conversationId ? { conversationId } : undefined);
};

/**
 * Chat tabs across the top of the Windows app, like a browser: each chat you open gets a tab, a click switches to it, and the
 * cross or the right-click menu closes it. Tabs for deleted chats go away by themselves.
 */
export const ChatTabs: React.FC = () => {
  const { colors } = useTheme();
  const active = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const tabs = useDesktopLayout((s) => s.tabs);
  const openTab = useDesktopLayout((s) => s.openTab);
  const setTabs = useDesktopLayout((s) => s.setTabs);

  useEffect(() => { if (active) openTab(active); }, [active, openTab]);
  useEffect(() => {
    const alive = tabs.filter((id) => conversations.some((c) => c.id === id));
    if (alive.length !== tabs.length) setTabs(alive);
  }, [tabs, conversations, setTabs]);

  if (!tabs.length) return null;

  const close = (id: string) => {
    const result = withoutTab(tabs, id, active);
    setTabs(result.tabs);
    if (result.next !== active) openChat(result.next ?? undefined);
  };
  const title = (id: string) => conversations.find((c) => c.id === id)?.title || 'New chat';

  return (
    <View style={[styles.strip, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="chat-tabs">
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {tabs.map((id) => {
          const on = id === active;
          return (
            <ContextMenu
              key={id}
              testID={`chat-tab-${id}`}
              items={() => [
                { label: 'Close tab', onPress: () => close(id) },
                { label: 'Close other tabs', onPress: () => { setTabs([id]); if (!on) openChat(id); } },
                { label: 'Close all tabs', onPress: () => setTabs([]) },
              ]}
            >
              <View style={[styles.tab, { borderColor: colors.border, backgroundColor: on ? colors.background : colors.surface }]}>
                <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => openChat(id)} style={styles.label}>
                  <Text numberOfLines={1} style={[styles.text, { color: on ? colors.text : colors.textSecondary }]}>{title(id)}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title(id)}`} onPress={() => close(id)} hitSlop={6}>
                  <Icon name="x" size={14} color={colors.textMuted} />
                </Pressable>
              </View>
            </ContextMenu>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="New chat" onPress={() => openChat()} style={styles.add} testID="chat-tabs-new">
          <Icon name="plus" size={16} color={colors.primary} />
        </Pressable>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  strip: { borderBottomWidth: 1, paddingHorizontal: SPACING.xs },
  tab: { width: TAB_WIDTH, flexDirection: 'row', alignItems: 'center', borderRightWidth: 1, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs + 2 },
  label: { flex: 1, marginRight: SPACING.xs },
  text: { ...TYPOGRAPHY.body },
  add: { justifyContent: 'center', paddingHorizontal: SPACING.md },
});

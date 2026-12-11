/**
 * The chat shown beside the chat list on wide screens. It is the same chat screen as the full-screen one: the pane
 * only gives it the route it would have had when opened from the list, so no chat logic is duplicated.
 */
import React, { useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { NavigationContext, NavigationRouteContext, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { ChatScreen } from './ChatScreen';
import { callHook, HOOKS } from '../bootstrap/hookRegistry';
import { useChatStore } from '../stores';
import { nameChatsInBackground } from '../services/autoChatTitle';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';

/** Wide enough for a list column and a readable chat column side by side (Android expanded width is 840 dp). */
export const SPLIT_MIN_WIDTH = 840;
export const LIST_PANE_WIDTH = 360;

/** The list column and, on wide screens, the chat pane beside it. */
export const ChatsSplitFrame: React.FC<{ split: boolean; pane: PaneRoute | null; onClose: () => void; children: React.ReactNode }> = ({ split, pane, onClose, children }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={split ? [styles.listPane, { borderRightColor: colors.border }] : styles.listFull}>{children}</View>
      {split && <ChatsSplitPane pane={pane} onClose={onClose} />}
    </View>
  );
};

export interface PaneRoute { conversationId?: string; privateChat?: boolean }

export function useSplitLayout(): boolean {
  return useWindowDimensions().width >= SPLIT_MIN_WIDTH;
}

export const ChatsSplitPane: React.FC<{ pane: PaneRoute | null; onClose: () => void }> = ({ pane, onClose }) => {
  const { colors } = useTheme();
  const parent = useNavigation();
  // Back in the pane closes the pane. Everything else goes to the real navigation.
  const navigation = useMemo(() => new Proxy(parent, { get: (target, key) => (key === 'goBack' ? onClose : Reflect.get(target, key)) }) as unknown as typeof parent, [parent, onClose]);
  const key = pane ? `${pane.conversationId ?? 'new'}-${pane.privateChat ? 'private' : 'saved'}` : 'empty';
  const route = useMemo(() => (pane ? { key: `pane-${key}`, name: 'Chat' as const, params: pane } : null), [pane, key]);
  if (!route) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.background }]} testID="chat-pane-empty">
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>Pick a chat to read it here, or start a new one.</Text>
      </View>
    );
  }
  return (
    <View style={styles.pane} testID="chat-pane">
      <NavigationContext.Provider value={navigation as unknown as NavigationProp<ParamListBase>}>
        <NavigationRouteContext.Provider value={route}>
          <PaneChat key={key} />
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>
    </View>
  );
};

/**
 * Inside the pane, switching chats or closing the pane removes the chat without the navigation "leave" events the
 * full-screen chat relies on. So the pane does the same two things itself when its chat goes away: stop read-aloud,
 * and name the chat it was showing.
 */
const PaneChat: React.FC = () => {
  useEffect(() => {
    const shown = useChatStore.getState().activeConversationId;
    return () => {
      callHook(HOOKS.audioStop);
      const id = shown ?? useChatStore.getState().activeConversationId;
      if (id) setTimeout(() => { nameChatsInBackground({ only: id, quietMs: 0 }).catch(() => undefined); }, 2500);
    };
  }, []);
  return <ChatScreen />;
};

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  listPane: { width: LIST_PANE_WIDTH, borderRightWidth: 1 },
  listFull: { flex: 1 },
  pane: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  emptyText: { ...TYPOGRAPHY.body, textAlign: 'center' },
});

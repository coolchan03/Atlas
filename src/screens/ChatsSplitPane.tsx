/**
 * The chat shown beside the chat list on tablets, unfolded foldables and wide windows. It is the same chat screen as the
 * full-screen one: the pane only gives it the route it would have had when opened from the list, so no chat logic is duplicated.
 *
 * Where the list, the chat and the side panel go (two or three panes, either side of a hinge, above and below a tabletop
 * fold) is decided by planWorkspace; this file only fills the slots. The open chat lives in the workspace store, so a fold,
 * rotation or resize that hides its pane brings it back, with its scroll position and draft, when the window grows again.
 */
import React, { useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { NavigationContext, NavigationRouteContext, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { ChatScreen } from './ChatScreen';
import { callHook, HOOKS } from '../bootstrap/hookRegistry';
import { useChatStore } from '../stores';
import { nameChatsInBackground } from '../services/autoChatTitle';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { useShell } from '../design/useShell';
import { useShellPrefs } from '../design/shellPrefs';
import { AdaptivePanes, useWorkspacePane, useWorkspacePlan } from '../tablet/AdaptivePanes';
import { ContextPane } from '../tablet/ContextPane';
import { LIST_PANE_WIDTH } from '../tablet/workspacePlan';
import { useWorkspace, type PaneRoute } from '../tablet/workspaceStore';

export type { PaneRoute } from '../tablet/workspaceStore';
export { LIST_PANE_WIDTH } from '../tablet/workspacePlan';
/** Android expanded width: from here a list and a readable chat fit side by side (kept for callers and tests). */
export const SPLIT_MIN_WIDTH = 840;

/** True when a chat picked from the list opens in a pane (wide window, or unfolded with a hinge), not full screen. */
export function useSplitLayout(): boolean {
  const window = useWindowDimensions();
  const shell = useShell();
  const box = useMemo(() => ({ x: shell.navWidth, y: 0, width: Math.max(0, window.width - shell.navWidth), height: window.height }), [shell.navWidth, window.width, window.height]);
  return useWorkspacePlan(box, { hasMain: false, hasContext: false, noList: false }).opensInPane;
}

/** Large windows show the side panel on demand (extra-large windows always have room for it). */
const SidePanelToggle: React.FC = () => {
  const { colors } = useTheme();
  const { targetSize, widthClass } = useShell();
  const plan = useWorkspacePane();
  const open = useShellPrefs((s) => s.inspectorOpen);
  const toggle = useShellPrefs((s) => s.toggleInspector);
  if (!plan?.canShowThree || widthClass !== 'large' || plan.mode === 'single') return null;
  return (
    <TouchableOpacity onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
      accessibilityLabel={open ? 'Hide side panel' : 'Show side panel'}
      style={[styles.toggle, { borderTopColor: colors.border, minHeight: targetSize }]} testID="side-panel-toggle">
      <Icon name="sidebar" size={18} color={colors.textSecondary} />
      <Text style={[styles.toggleText, { color: colors.textSecondary }]}>{open ? 'Hide side panel' : 'Show side panel'}</Text>
    </TouchableOpacity>
  );
};

/** The list column and, on wide or unfolded screens, the chat pane and the side panel beside it. */
export const ChatsSplitFrame: React.FC<{ split: boolean; pane: PaneRoute | null; onClose: () => void; children: React.ReactNode }> = ({ pane, onClose, children }) => {
  return (
    <AdaptivePanes
      hostId="chats"
      testID="chats-workspace"
      listWidth={LIST_PANE_WIDTH}
      hasMain={!!pane}
      list={<View style={styles.list}><View style={styles.list}>{children}</View><SidePanelToggle /></View>}
      main={<ChatsSplitPane pane={pane} onClose={onClose} />}
      context={<ContextPane kind="chat" />}
    />
  );
};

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
  // Counted so "Ask about" on a tool reuses this chat instead of opening a second chat screen.
  const countChat = useWorkspace((s) => s.countChat);
  useEffect(() => countChat('pane'), [countChat]);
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
  list: { flex: 1, minHeight: 0 },
  pane: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  emptyText: { ...TYPOGRAPHY.body, textAlign: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, borderTopWidth: StyleSheet.hairlineWidth },
  toggleText: { ...TYPOGRAPHY.bodySmall },
});

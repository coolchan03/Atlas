/**
 * Tabs across the top of the Windows app's workspace, like a browser or an editor: every chat, saved artifact and project document
 * you open gets a tab, and so does every tool opened larger. A click shows it, the cross or a middle click closes it, a drag moves it, and the right-click menu closes
 * others, docks or expands an artifact, or reopens the last closed tab. Tabs for deleted items go away by themselves.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { isMiddleClickClose } from './desktopConveniences';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useChatStore } from '../stores';
import { useArtifacts } from '../artifacts/store';
import { getWidget, useWidgetInstances } from '../widgets/host';
import { ACTION_HANDLERS } from '../navigation/shortcutActions';
import { useDesktopLayout } from './desktopLayout';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { closeOtherTabs, closeTab, closeTabsToRight, openBeside, reopenClosedTab, showTab } from './workspaceActions';
import { useStoresReady } from './storesReady';
import { pruneTabScreens } from './tabScreens';
import { presentItem } from './workspacePresentation';
import { tabForRoute, tabKey, type WorkspaceTab } from './workspaceTabs';
import { useCurrentRoute } from './useCurrentRoute';

const TAB_WIDTH = 180;
const DRAG_TYPE = 'text/x-atlantis-tab';
export const TAB_ICONS: Record<WorkspaceTab['kind'], string> = { chat: 'message-square', artifact: 'layers', document: 'file-text', widget: 'grid' };

interface TitleSources {
  conversations: Array<{ id: string; title: string }>;
  artifacts: Array<{ id: string; title: string }>;
  instances: Record<string, { widgetId: string; dirty?: boolean }>;
}

/** The name a tab shows: the item's own title where it has one, so a renamed chat or artifact renames its tab. */
export function tabTitle(t: WorkspaceTab, from: TitleSources): string {
  if (t.kind === 'chat') return from.conversations.find((c) => c.id === t.id)?.title || 'New chat';
  if (t.kind === 'artifact') return from.artifacts.find((a) => a.id === t.id)?.title || t.title || 'Artifact';
  if (t.kind === 'widget') {
    const inst = from.instances[t.id];
    const name = (inst && getWidget(inst.widgetId)?.title) || t.title || 'Tool';
    return inst?.dirty ? `${name} (unsaved)` : name;
  }
  return t.title || 'Document';
}

/** Whether a tab's item still exists. Documents are checked by their screen, which says when a file is gone. */
export function tabAlive(t: WorkspaceTab, from: TitleSources): boolean {
  if (t.kind === 'chat') return from.conversations.some((c) => c.id === t.id);
  if (t.kind === 'artifact') return from.artifacts.some((a) => a.id === t.id);
  if (t.kind === 'widget') return !!from.instances[t.id];
  return true;
}

type HoverState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };
type DomNode = { addEventListener?: (t: string, cb: (e: any) => void) => void; removeEventListener?: (t: string, cb: (e: any) => void) => void; setAttribute?: (k: string, v: string) => void };

/** Middle click closes a tab and a drag moves it; both only where the page is a real DOM (the Windows app and the web). */
function useTabPointer(ref: React.RefObject<View | null>, key: string, index: number): void {
  const live = useRef({ key, index });
  live.current = { key, index };
  useEffect(() => {
    const node = ref.current as unknown as DomNode | null;
    if (!node?.addEventListener || !node.removeEventListener) return undefined;
    node.setAttribute?.('draggable', 'true');
    const handlers: Record<string, (e: any) => void> = {
      auxclick: (e) => { if (isMiddleClickClose(e)) { e.preventDefault(); closeTab(live.current.key); } },
      dragstart: (e) => { e.dataTransfer?.setData(DRAG_TYPE, live.current.key); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; },
      dragover: (e) => { if (Array.from(e.dataTransfer?.types ?? []).includes(DRAG_TYPE)) e.preventDefault(); },
      drop: (e) => {
        const dragged = e.dataTransfer?.getData(DRAG_TYPE);
        if (!dragged) return;
        e.preventDefault();
        useDesktopLayout.getState().moveTab(dragged, live.current.index);
      },
    };
    for (const [type, cb] of Object.entries(handlers)) node.addEventListener(type, cb);
    return () => { for (const [type, cb] of Object.entries(handlers)) node.removeEventListener?.(type, cb); };
  }, [ref]);
}

export const WorkspaceTabs: React.FC = () => {
  const { colors } = useTheme();
  const route = useCurrentRoute();
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const artifacts = useArtifacts((s) => s.artifacts);
  const instances = useWidgetInstances((s) => s.instances);
  const tabs = useDesktopLayout((s) => s.tabs);
  const activeTabKey = useDesktopLayout((s) => s.activeTabKey);
  const current = useMemo(() => tabForRoute(route, activeConversationId), [route, activeConversationId]);
  const currentKey = current ? tabKey(current) : null;

  // The screen in front becomes a tab (or comes forward), however it was opened.
  useEffect(() => { if (current) useDesktopLayout.getState().openTab(current); }, [current]);
  // Tabs for chats, artifacts and tools that no longer exist close by themselves, but only once the saved ones have loaded:
  // before that, a restored chat tab would look deleted.
  const ready = useStoresReady();
  useEffect(() => {
    if (!ready) return;
    const alive = tabs.filter((t) => tabAlive(t, { conversations, artifacts, instances }));
    if (alive.length !== tabs.length) useDesktopLayout.getState().setTabs(alive);
  }, [ready, tabs, conversations, artifacts, instances]);
  // Each tab has its own screen; a closed tab's screen leaves the stack.
  useEffect(() => { if (ready) pruneTabScreens(tabs); }, [ready, tabs, currentKey]);

  if (!tabs.length) return null;

  const title = (t: WorkspaceTab): string => tabTitle(t, { conversations, artifacts, instances });

  return (
    <View style={[styles.strip, { borderColor: colors.border, backgroundColor: colors.surface, minHeight: SIZES.tabStrip }]} accessibilityRole="tablist" testID="workspace-tabs">
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {tabs.map((t, i) => (
          <Tab key={tabKey(t)} tab={t} index={i} title={title(t)} on={tabKey(t) === (currentKey ?? activeTabKey)} />
        ))}
        <Pressable accessibilityRole="button" accessibilityLabel="New chat" onPress={() => ACTION_HANDLERS.newChat?.()} style={styles.add} testID="workspace-tabs-new">
          <Icon name="plus" size={SIZES.icon.sm} color={colors.primary} />
        </Pressable>
      </ScrollView>
    </View>
  );
};


function tabMenu(tab: WorkspaceTab, title: string): MenuItem[] {
  const key = tabKey(tab);
  const layout = useDesktopLayout.getState();
  const items: MenuItem[] = [
    { label: 'Close tab', onPress: () => closeTab(key) },
    { label: 'Close other tabs', onPress: () => closeOtherTabs(tab) },
    { label: 'Close tabs to the right', onPress: () => closeTabsToRight(key) },
  ];
  items.push({ label: 'Open beside', onPress: () => openBeside(tab) });
  if (tab.kind === 'widget') {
    items.push({ label: 'Dock in the inspector', onPress: () => presentItem({ kind: 'widget', instanceId: tab.id, title }, 'docked') });
  }
  if (tab.kind === 'artifact') {
    items.push({ label: 'Dock beside the chat', onPress: () => presentItem({ kind: 'artifact', artifactId: tab.id, title }, 'docked') });
    items.push({ label: 'Expand', onPress: () => presentItem({ kind: 'artifact', artifactId: tab.id, title }, 'expanded') });
  }
  if (layout.closedTabs.length) items.push({ label: 'Reopen closed tab', onPress: reopenClosedTab });
  return items;
}

function Tab({ tab, index, title, on }: { tab: WorkspaceTab; index: number; title: string; on: boolean }) {
  const { colors } = useTheme();
  const ref = useRef<View>(null);
  const key = tabKey(tab);
  useTabPointer(ref, key, index);
  return (
    <ContextMenu testID={`workspace-tab-${key}`} items={() => tabMenu(tab, title)}>
      <View ref={ref} style={[styles.tab, { borderColor: colors.border, backgroundColor: on ? colors.background : colors.surface }]}>
        {on ? <View style={[styles.marker, { backgroundColor: colors.primary }]} /> : null}
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: on }}
          accessibilityLabel={title}
          onPress={() => showTab(tab)}
          style={({ focused }: HoverState) => [styles.label, { borderColor: focused ? colors.borderFocus : colors.surface }]}
        >
          <Icon name={TAB_ICONS[tab.kind]} size={SIZES.icon.sm - 2} color={on ? colors.primary : colors.textMuted} />
          <Text numberOfLines={1} style={[styles.text, { color: on ? colors.text : colors.textSecondary }]}>{title}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={() => closeTab(key)} hitSlop={6} testID={`workspace-tab-close-${key}`}>
          <Icon name="x" size={14} color={colors.textMuted} />
        </Pressable>
      </View>
    </ContextMenu>
  );
}

const styles = StyleSheet.create({
  strip: { borderBottomWidth: 1, paddingHorizontal: SPACING.xs },
  tab: { width: TAB_WIDTH, height: '100%', flexDirection: 'row', alignItems: 'center', borderRightWidth: 1, paddingHorizontal: SPACING.sm },
  marker: { position: 'absolute', left: 0, right: 0, top: 0, height: 2 },
  label: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginRight: SPACING.xs, paddingVertical: SPACING.xs + 2, borderWidth: 1, borderRadius: 4 },
  text: { ...TYPOGRAPHY.body, flexShrink: 1 },
  add: { justifyContent: 'center', paddingHorizontal: SPACING.md },
});

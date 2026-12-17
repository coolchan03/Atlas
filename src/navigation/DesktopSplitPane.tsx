/**
 * The pane beside the main tab in the Windows app (addendum part 4): a document beside a sheet, a file beside a tool, or the
 * assistant beside your work. It runs the same screens as the main workspace (chat, project document, artifact) in a small
 * navigator of its own, and a tool through the widget host, so each side keeps its own place and nothing is copied. A link to any other page opens in the
 * main workspace; Back in the pane closes the pane. Only one chat can be on screen at a time, so a chat beside a chat waits.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer, NavigationIndependentTree, type NavigationAction } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ChatScreen, ProjectDocumentScreen } from '../screens';
import { ArtifactsScreen } from '../screens/ArtifactsScreen';
import { WidgetFrame, useWidgetInstances } from '../widgets/host';
import { useChatStore } from '../stores/chatStore';
import { useArtifacts } from '../artifacts/store';
import { navigationRef } from '../utils/navigationRef';
import { useDesktopLayout } from '../windowsHost/desktopLayout';
import { closeBeside, swapBeside } from '../windowsHost/workspaceActions';
import { NEW_CHAT, routeForTab, tabKey, type WorkspaceTab } from '../windowsHost/workspaceTabs';
import { TAB_ICONS, tabTitle } from '../windowsHost/WorkspaceTabs';
import { useCurrentRoute } from '../windowsHost/useCurrentRoute';

const Side = createNativeStackNavigator();

/** Back in the pane closes it; any other page the pane cannot show opens in the main workspace. */
function onUnhandled(action: NavigationAction): void {
  if (action.type === 'GO_BACK' || action.type === 'POP' || action.type === 'POP_TO_TOP') { closeBeside(); return; }
  if (navigationRef.isReady()) navigationRef.dispatch(action);
}

/** A new chat in the pane gets its id once it starts, so the pane reopens the same chat after a restart. */
function useAdoptNewChat(split: WorkspaceTab): void {
  const active = useChatStore((s) => s.activeConversationId);
  const atOpen = useRef(active);
  useEffect(() => {
    if (split.kind === 'chat' && split.id === NEW_CHAT && active && active !== atOpen.current) {
      useDesktopLayout.getState().setSplit({ kind: 'chat', id: active, title: split.title });
    }
  }, [active, split]);
}

const SCREENS: Array<{ name: string; component: React.ComponentType<any> }> = [
  { name: 'Chat', component: ChatScreen },
  { name: 'ProjectDocument', component: ProjectDocumentScreen },
  { name: 'Artifacts', component: ArtifactsScreen },
];

function SplitBody({ split }: { split: WorkspaceTab }) {
  const { colors } = useTheme();
  useAdoptNewChat(split);
  if (split.kind === 'widget') {
    // A tool needs no screen around it: the widget host draws the same instance the main tab or Home shows.
    return <ScrollView contentContainerStyle={styles.tool}><WidgetFrame instanceId={split.id} presentation="workspace" onClosed={closeBeside} /></ScrollView>;
  }
  const route = routeForTab(split);
  return (
    <NavigationIndependentTree>
      <NavigationContainer key={tabKey(split)} onUnhandledAction={onUnhandled}>
        <Side.Navigator initialRouteName={route.name} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'none' }}>
          {SCREENS.map((screen) => (
            <Side.Screen key={screen.name} name={screen.name} component={screen.component}
              initialParams={screen.name === route.name ? route.params : undefined} />
          ))}
        </Side.Navigator>
      </NavigationContainer>
    </NavigationIndependentTree>
  );
}

export const DesktopSplitPane: React.FC<{ width: number }> = ({ width }) => {
  const { colors } = useTheme();
  const split = useDesktopLayout((s) => s.split);
  const conversations = useChatStore((s) => s.conversations);
  const artifacts = useArtifacts((s) => s.artifacts);
  const instances = useWidgetInstances((s) => s.instances);
  const front = useCurrentRoute();
  if (!split) return null;
  const title = split.id === NEW_CHAT ? split.title ?? 'Assistant' : tabTitle(split, { conversations, artifacts, instances });
  const chatClash = split.kind === 'chat' && front?.name === 'Chat';
  return (
    <View style={[styles.pane, { width, borderColor: colors.border }]} testID="desktop-split" accessibilityLabel={`${title}, beside`}>
      <View style={[styles.header, { borderColor: colors.border, backgroundColor: colors.surface, minHeight: SIZES.tabStrip }]}>
        <Icon name={TAB_ICONS[split.kind]} size={SIZES.icon.sm - 2} color={colors.textMuted} />
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>{title}</Text>
        {split.id !== NEW_CHAT ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Swap sides" hitSlop={6} onPress={swapBeside} testID="desktop-split-swap">
            <Icon name="repeat" size={SIZES.icon.sm} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Close the pane beside" hitSlop={6} onPress={closeBeside} testID="desktop-split-close">
          <Icon name="x" size={SIZES.icon.sm} color={colors.textMuted} />
        </Pressable>
      </View>
      {chatClash ? (
        <Text style={[styles.note, { color: colors.textMuted }]} testID="desktop-split-chat-clash">
          A chat is open in the main tab, so the assistant waits here. Switch the main tab to a document or a tool to use it.
        </Text>
      ) : (
        <View style={styles.fill}><SplitBody split={split} /></View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  pane: { borderLeftWidth: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, borderBottomWidth: 1 },
  title: { ...TYPOGRAPHY.body, flex: 1 },
  fill: { flex: 1 },
  note: { ...TYPOGRAPHY.bodySmall, padding: SPACING.md },
  tool: { padding: SPACING.md },
});

/**
 * The pane beside the main tab in the Windows app (addendum part 4): a document beside a sheet, a file beside a tool, or your
 * work beside the assistant. It runs the same screens as the main workspace (project document, artifact) in a small navigator of
 * its own, and a tool through the widget host, so each side keeps its own place and nothing is copied. A link to any other page
 * opens in the main workspace; Back in the pane closes the pane. A chat never runs here: there is one chat screen, in the main
 * workspace, so the assistant and its queued messages are the chat you already have (see toggleAssistant).
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer, NavigationIndependentTree, type NavigationAction } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ProjectDocumentScreen } from '../screens';
import { ArtifactsScreen } from '../screens/ArtifactsScreen';
import { WidgetFrame, useWidgetInstances } from '../widgets/host';
import { useChatStore } from '../stores/chatStore';
import { useArtifacts } from '../artifacts/store';
import { navigationRef } from '../utils/navigationRef';
import { useDesktopLayout } from '../windowsHost/desktopLayout';
import { closeBeside, swapBeside } from '../windowsHost/workspaceActions';
import { routeForTab, tabKey, type WorkspaceTab } from '../windowsHost/workspaceTabs';
import { TAB_ICONS, tabTitle } from '../windowsHost/WorkspaceTabs';
import { useCurrentRoute } from '../windowsHost/useCurrentRoute';

const Side = createNativeStackNavigator();

/** Back in the pane closes it; any other page the pane cannot show opens in the main workspace. */
function onUnhandled(action: NavigationAction): void {
  if (action.type === 'GO_BACK' || action.type === 'POP' || action.type === 'POP_TO_TOP') { closeBeside(); return; }
  if (navigationRef.isReady()) navigationRef.dispatch(action);
}

const SCREENS: Array<{ name: string; component: React.ComponentType<any> }> = [
  { name: 'ProjectDocument', component: ProjectDocumentScreen },
  { name: 'Artifacts', component: ArtifactsScreen },
];

function SplitBody({ split }: { split: WorkspaceTab }) {
  const { colors } = useTheme();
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
  const frontIsChat = useCurrentRoute()?.name === 'Chat';
  if (!split || split.kind === 'chat') return null;
  const title = tabTitle(split, { conversations, artifacts, instances });
  return (
    <View style={[styles.pane, { width, borderColor: colors.border }]} testID="desktop-split" accessibilityLabel={`${title}, beside`}>
      <View style={[styles.header, { borderColor: colors.border, backgroundColor: colors.surface, minHeight: SIZES.tabStrip }]}>
        <Icon name={TAB_ICONS[split.kind]} size={SIZES.icon.sm - 2} color={colors.textMuted} />
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>{title}</Text>
        {!frontIsChat ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Swap sides" hitSlop={6} onPress={swapBeside} testID="desktop-split-swap">
            <Icon name="repeat" size={SIZES.icon.sm} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Close the pane beside" hitSlop={6} onPress={closeBeside} testID="desktop-split-close">
          <Icon name="x" size={SIZES.icon.sm} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={styles.fill}><SplitBody split={split} /></View>
    </View>
  );
};

const styles = StyleSheet.create({
  pane: { borderLeftWidth: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, borderBottomWidth: 1 },
  title: { ...TYPOGRAPHY.body, flex: 1 },
  fill: { flex: 1 },
  tool: { padding: SPACING.md },
});

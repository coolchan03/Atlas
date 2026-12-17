/**
 * The side panel next to a chat on tablets and unfolded foldables (spec parts 5, 6 and 11).
 *
 * When a preview, an artifact or a document was opened beside the chat, it shows that, using the same screen the phone
 * opens full screen (given the route it would have had), so nothing is rebuilt. Otherwise, on a three-pane layout, it shows
 * what belongs to the open chat: its project's documents and the artifacts saved from it.
 */
import React, { createContext, useContext, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { NavigationContext, NavigationRouteContext, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useShell } from '../design/useShell';
import { useChatStore } from '../stores';
import { useArtifacts } from '../artifacts/store';
import { DocumentReader } from '../components/TabletDocumentPane';
import { closeBeside, openBeside, useWorkspace, type BesideContent } from './workspaceStore';

/** True inside the side panel, so a preview there does not offer to open itself beside the chat again. */
export const InBesidePane = createContext(false);
export const useInBesidePane = (): boolean => useContext(InBesidePane);

function besideComponent(screen: BesideContent['screen']): React.ComponentType<any> {
  /* eslint-disable @typescript-eslint/no-require-imports -- loaded when shown, so the side panel does not pull every screen in */
  switch (screen) {
    case 'CodePreview': return require('../components/CodePreviewScreen').CodePreviewScreen;
    case 'Artifacts': return require('../screens/ArtifactsScreen').ArtifactsScreen;
    case 'DocumentPreview': return require('../screens/DocumentPreviewScreen').DocumentPreviewScreen;
    case 'ProjectDocuments': return ProjectDocuments;
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

const ProjectDocuments: React.FC<{ route: { params?: { projectId?: string } } }> = ({ route }) =>
  (route.params?.projectId ? <DocumentReader projectId={route.params.projectId} /> : null);

/** Hosts a full-screen screen inside the panel: its Back closes the panel, everything else goes to the real navigation. */
const RouteHost: React.FC<{ content: BesideContent }> = ({ content }) => {
  let parent: ReturnType<typeof useNavigation> | null = null;
  try { parent = useNavigation(); } catch { parent = null; } // eslint-disable-line react-hooks/rules-of-hooks -- always called once
  const navigation = useMemo(() => new Proxy((parent ?? {}) as object, {
    get: (target, key) => (key === 'goBack' || key === 'pop' ? closeBeside : Reflect.get(target, key)),
  }) as unknown as NavigationProp<ParamListBase>, [parent]);
  const route = useMemo(() => ({ key: `beside-${content.screen}`, name: content.screen, params: content.params }), [content]);
  const Screen = besideComponent(content.screen);
  return (
    <NavigationContext.Provider value={navigation}>
      <NavigationRouteContext.Provider value={route}>
        <Screen route={route} navigation={navigation} />
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>
  );
};

/** What belongs to the open chat, when nothing was opened beside it. */
const ChatContext: React.FC = () => {
  const { colors } = useTheme();
  const conversation = useChatStore((s) => s.conversations.find((c) => c.id === s.activeConversationId));
  const artifacts = useArtifacts((s) => s.artifacts);
  const saved = useMemo(() => (conversation ? artifacts.filter((a) => a.source?.conversationId === conversation.id) : []), [artifacts, conversation]);
  // Private and locked chats show nothing here: the panel must not reveal what the chat keeps to itself.
  const hidden = !conversation || conversation.isPrivate || !!conversation.pinVerifier;
  const projectId = hidden ? undefined : conversation?.projectId ?? undefined;
  if (hidden) {
    return <View style={styles.empty} testID="context-empty"><Text style={[styles.muted, { color: colors.textMuted }]}>Files, documents and artifacts from the open chat show here.</Text></View>;
  }
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} testID="context-chat">
      {saved.length > 0 && <Text style={[styles.heading, { color: colors.text }]}>Artifacts from this chat</Text>}
      {saved.map((a) => (
        <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityLabel={`Open ${a.title} beside the chat`}
          onPress={() => openBeside('Artifacts', { artifactId: a.id }, a.title)}
          style={[styles.row, { borderColor: colors.border }]} testID={`context-artifact-${a.id}`}>
          <Icon name={a.format === 'code' ? 'code' : 'file-text'} size={16} color={colors.textSecondary} />
          <Text style={[styles.rowText, { color: colors.text }]} numberOfLines={1}>{a.title}</Text>
        </TouchableOpacity>
      ))}
      {projectId ? <View style={styles.reader}><DocumentReader projectId={projectId} /></View> : null}
      {!projectId && saved.length === 0 ? <Text style={[styles.muted, { color: colors.textMuted }]}>Code, previews and documents you open from this chat show here, next to it.</Text> : null}
    </ScrollView>
  );
};

export const ContextPane: React.FC<{ testID?: string }> = ({ testID }) => {
  const { colors } = useTheme();
  const { targetSize } = useShell();
  const beside = useWorkspace((s) => s.beside);
  return (
    <InBesidePane.Provider value>
      <View style={[styles.fill, { backgroundColor: colors.surface }]} testID={testID ?? 'context-pane'}>
        {beside ? (
          <View style={[styles.bar, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{beside.title}</Text>
            <TouchableOpacity onPress={closeBeside} accessibilityRole="button" accessibilityLabel="Close side panel"
              hitSlop={8} style={[styles.close, { minWidth: targetSize, minHeight: targetSize }]} testID="context-close">
              <Icon name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={styles.fill}>
          {/* Keyed on what is shown: a different artifact is a new screen, a resize is not. */}
          {beside ? <RouteHost key={`${beside.screen}-${JSON.stringify(beside.params ?? {})}`} content={beside} /> : <ChatContext />}
        </View>
      </View>
    </InBesidePane.Provider>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  content: { padding: SPACING.md, gap: SPACING.sm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  muted: { ...TYPOGRAPHY.body, textAlign: 'center' },
  heading: { ...TYPOGRAPHY.h3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: 48 },
  rowText: { ...TYPOGRAPHY.body, flex: 1 },
  reader: { minHeight: 320 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: SPACING.md, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  close: { alignItems: 'center', justifyContent: 'center' },
});

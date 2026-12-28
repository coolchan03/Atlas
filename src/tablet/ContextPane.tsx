/**
 * The side panel next to a chat, a document or a tool on tablets and unfolded foldables (spec parts 5, 6, 11; addendum 4).
 *
 * When something was opened beside, it shows that, using the same screen a phone opens full screen (given the route it
 * would have had), so no tool is built twice and its own state and controls work as usual, with no chat needed.
 * Otherwise it offers what can open beside, and next to a chat it also shows that chat's project documents and artifacts.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { keepPress } from '../utils/pressGuard';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { NavigationContext, NavigationRouteContext, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useShell } from '../design/useShell';
import { useChatStore } from '../stores';
import { useArtifacts } from '../artifacts/store';
import { DocumentReader } from '../components/TabletDocumentPane';
import { useWorkspaceHostId } from './AdaptivePanes';
import { InBesidePane } from './besideContext';
import { BESIDE_TITLES, changeBeside, closeBeside, useWorkspace, type BesideContent, type BesideScreen } from './workspaceStore';
import { useProjectStore } from '../stores';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { listWidgets } from '../widgets/host/registry';
import { useWidgetInstances } from '../widgets/host/instances';
import { WidgetFrame } from '../widgets/host/WidgetFrame';
import { askAboutSelection, useAskSelections } from './askAbout';

/** A PIN-locked project's documents and chats stay out of the side panel unless it is unlocked this session. */
export function useProjectReadable(projectId: string | undefined | null): boolean {
  const locked = useProjectStore((s) => !!s.projects.find((p) => p.id === projectId)?.pinVerifier);
  return !!projectId && (!locked || isProtectedProjectUnlocked(projectId));
}

const ProjectDocuments: React.FC<{ route: { params?: { projectId?: string } } }> = ({ route }) => {
  const readable = useProjectReadable(route.params?.projectId);
  const { colors } = useTheme();
  if (!route.params?.projectId) return null;
  if (!readable) return <Text style={[styles.hint, styles.content, { color: colors.textMuted }]} testID="context-locked">This project is locked. Open it to see its documents.</Text>;
  return <DocumentReader projectId={route.params.projectId} />;
};

/** Counts a chat shown beside, so a second one is never opened next to it. */
const CountBesideChat: React.FC = () => {
  const count = useWorkspace((s) => s.countChat);
  useEffect(() => count('beside'), [count]);
  return null;
};

/** Loaded when shown, so the side panel does not pull every screen in. */
function besideComponent(screen: BesideScreen): React.ComponentType<any> {
  switch (screen) {
    case 'CodePreview': return require('../components/CodePreviewScreen').CodePreviewScreen;
    case 'Artifacts': return require('../screens/ArtifactsScreen').ArtifactsScreen;
    case 'DocumentPreview': return require('../screens/DocumentPreviewScreen').DocumentPreviewScreen;
    case 'ProjectDocuments': return ProjectDocuments;
    case 'Chat': return require('../screens/ChatScreen').ChatScreen;
    case 'FieldCalc': return require('../screens/FieldCalcScreen').FieldCalcScreen;
    case 'CodeSandbox': return require('../screens/CodeSandboxScreen').CodeSandboxScreen;
    case 'Database': return require('../database/DatabaseScreen').DatabaseScreen;
    case 'TaskCenter': return require('../tasks/TaskCenterScreen').TaskCenterScreen;
    case 'Widget': return require('../widgets/host/WidgetScreen').WidgetScreen;
  }
}

/** What a person can open beside their work by hand. Each one works by its own controls; the assistant is one choice. */
export const BESIDE_CHOICES: Array<{ screen: BesideScreen; icon: string; hint: string }> = [
  { screen: 'Artifacts', icon: 'folder', hint: 'Documents, code and files you saved' },
  { screen: 'Database', icon: 'grid', hint: 'Tables you can edit cell by cell' },
  { screen: 'FieldCalc', icon: 'hash', hint: 'Calculators that work offline' },
  { screen: 'CodeSandbox', icon: 'terminal', hint: 'Run code and see its output' },
  { screen: 'TaskCenter', icon: 'check-square', hint: 'Running, queued and finished tasks' },
  { screen: 'Chat', icon: 'message-circle', hint: 'Ask the assistant about what you are working on' },
];

/** Hosts a full-screen screen inside the panel: its Back closes the panel, everything else goes to the real navigation. */
const RouteHost: React.FC<{ content: BesideContent; host: string }> = ({ content, host }) => {
  let parent: ReturnType<typeof useNavigation> | null = null;
  try { parent = useNavigation(); } catch { parent = null; } // eslint-disable-line react-hooks/rules-of-hooks -- always called once
  const navigation = useMemo(() => new Proxy((parent ?? {}) as object, {
    get: (target, key) => (key === 'goBack' || key === 'pop' ? () => changeBeside(host, null) : Reflect.get(target, key)),
  }) as unknown as NavigationProp<ParamListBase>, [parent, host]);
  const route = useMemo(() => ({ key: `beside-${host}-${content.screen}`, name: content.screen, params: content.params }), [content, host]);
  const Screen = besideComponent(content.screen);
  return (
    <NavigationContext.Provider value={navigation}>
      <NavigationRouteContext.Provider value={route}>
        {content.screen === 'Chat' ? <CountBesideChat /> : null}
        <Screen route={route} navigation={navigation} />
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>
  );
};

/** The list of things that can open beside the current work. */
export const BesideChoices: React.FC<{ host: string; onPicked?: () => void; exclude?: BesideScreen }> = ({ host, onPicked, exclude }) => {
  const { colors } = useTheme();
  const { targetSize } = useShell();
  const activeChat = useChatStore((s) => s.activeConversationId);
  // A chat already open elsewhere (this tool was opened from it) is the assistant: "Ask about" goes back to it, and no
  // second chat screen is opened beside, which would switch that chat and stop its queued messages.
  const chatOpen = useWorkspace((s) => s.chatMounts.route + s.chatMounts.pane > 0);
  return (
    <View style={styles.choices} testID="beside-choices">
      <Text style={[styles.heading, { color: colors.text }]}>Open beside</Text>
      <AskRow host={host} onPicked={onPicked} />
      {BESIDE_CHOICES.filter((c) => c.screen !== exclude && !(c.screen === 'Chat' && chatOpen)).map((c) => (
        <TouchableOpacity key={c.screen} accessibilityRole="button" accessibilityLabel={`Open ${BESIDE_TITLES[c.screen]} beside`}
          accessibilityHint={c.hint} testID={`beside-choice-${c.screen}`}
          style={[styles.row, { borderColor: colors.border, minHeight: targetSize }]}
          onPress={() => {
            // The assistant opens on the chat in use, or a new one; nothing is sent until the person writes.
            const params = c.screen === 'Chat' && activeChat ? { conversationId: activeChat } : undefined;
            changeBeside(host, { screen: c.screen, params, title: BESIDE_TITLES[c.screen] });
            onPicked?.();
          }}>
          <Icon name={c.icon} size={18} color={colors.primary} />
          <View style={styles.fill}>
            <Text style={[styles.rowText, { color: colors.text }]}>{BESIDE_TITLES[c.screen]}</Text>
            <Text style={[styles.hint, { color: colors.textMuted }]}>{c.hint}</Text>
          </View>
        </TouchableOpacity>
      ))}
      <WidgetChoices host={host} onPicked={onPicked} />
    </View>
  );
};

/** What belongs to the open chat: its artifacts and its project's documents. Private and locked chats show nothing. */
const ChatContext: React.FC<{ host: string }> = ({ host }) => {
  const { colors } = useTheme();
  const conversation = useChatStore((s) => s.conversations.find((c) => c.id === s.activeConversationId));
  const artifacts = useArtifacts((s) => s.artifacts);
  const saved = useMemo(() => (conversation ? artifacts.filter((a) => a.source?.conversationId === conversation.id) : []), [artifacts, conversation]);
  const projectReadable = useProjectReadable(conversation?.projectId);
  const hidden = !conversation || conversation.isPrivate || !!conversation.pinVerifier || (!!conversation.projectId && !projectReadable);
  const projectId = hidden ? undefined : conversation?.projectId ?? undefined;
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} testID="context-chat">
      {!hidden && saved.length > 0 && <Text style={[styles.heading, { color: colors.text }]}>Artifacts from this chat</Text>}
      {!hidden && saved.map((a) => (
        <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityLabel={`Open ${a.title} beside the chat`}
          onPress={() => changeBeside(host, { screen: 'Artifacts', params: { artifactId: a.id }, title: a.title })}
          style={[styles.row, { borderColor: colors.border }]} testID={`context-artifact-${a.id}`}>
          <Icon name={a.format === 'code' ? 'code' : 'file-text'} size={16} color={colors.textSecondary} />
          <Text style={[styles.rowText, styles.fill, { color: colors.text }]} numberOfLines={1}>{a.title}</Text>
        </TouchableOpacity>
      ))}
      {projectId ? <View style={styles.reader}><DocumentReader projectId={projectId} /></View> : null}
      <BesideChoices host={host} exclude="Chat" />
    </ScrollView>
  );
};

/** A shared-host widget in the panel: the same instance as its inline card, with the widget's own pin and close (which asks first when there are unsaved edits). */
const BesideWidget: React.FC<{ instanceId: string; host: string }> = ({ instanceId, host }) => (
  <ScrollView contentContainerStyle={styles.content} testID="context-widget">
    <WidgetFrame instanceId={instanceId} presentation="workspace" onClosed={() => closeBeside(host)} />
  </ScrollView>
);

/** Ask the assistant about what is selected in the work beside it. Only the selection goes, and only when Send is pressed. */
const AskRow: React.FC<{ host: string; onPicked?: () => void }> = ({ host, onPicked }) => {
  const { colors } = useTheme();
  const { targetSize } = useShell();
  const sel = useAskSelections((s) => s.byHost[host]);
  if (!sel) return null;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Ask about ${sel.label}`} testID="beside-ask-selection"
      accessibilityHint="Opens the assistant with only this part in the message box. Nothing is sent until you press Send."
      style={[styles.row, { borderColor: colors.border, minHeight: targetSize }]}
      onPress={() => { askAboutSelection(host); onPicked?.(); }}>
      <Icon name="help-circle" size={18} color={colors.primary} />
      <View style={styles.fill}>
        <Text style={[styles.rowText, { color: colors.text }]}>Ask about {sel.label}</Text>
        <Text style={[styles.hint, { color: colors.textMuted }]}>Only this part is shared, after you press Send</Text>
      </View>
    </TouchableOpacity>
  );
};

/** Widgets from the shared host that have a roomy presentation, offered next to the screens above. */
const WidgetChoices: React.FC<{ host: string; onPicked?: () => void }> = ({ host, onPicked }) => {
  const { colors } = useTheme();
  const { targetSize } = useShell();
  const widgets = listWidgets().filter((w) => w.kind === 'widget' && w.presentations.includes('workspace') && !w.unavailable?.());
  return (
    <>
      {widgets.map((w) => (
        <TouchableOpacity key={w.id} accessibilityRole="button" accessibilityLabel={`Open ${w.title} beside`} accessibilityHint={w.description}
          testID={`beside-widget-${w.id}`} style={[styles.row, { borderColor: colors.border, minHeight: targetSize }]}
          onPress={() => {
            const id = useWidgetInstances.getState().open(w.id, { place: `beside:${host}` });
            changeBeside(host, { screen: 'Widget', params: { instanceId: id }, title: w.title });
            onPicked?.();
          }}>
          <Icon name={w.icon} size={18} color={colors.primary} />
          <View style={styles.fill}>
            <Text style={[styles.rowText, { color: colors.text }]}>{w.title}</Text>
            <Text style={[styles.hint, { color: colors.textMuted }]}>{w.description}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </>
  );
};

export const ContextPane: React.FC<{ kind?: 'chat' | 'tool'; testID?: string }> = ({ kind = 'tool', testID }) => {
  const { colors } = useTheme();
  const { targetSize } = useShell();
  const host = useWorkspaceHostId() ?? 'default';
  const beside = useWorkspace((s) => s.besides[host]);
  return (
    <InBesidePane.Provider value>
      <View style={[styles.fill, { backgroundColor: colors.surface }]} testID={testID ?? 'context-pane'}>
        {beside && beside.screen !== 'Widget' ? (
          <View style={[styles.bar, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{beside.title}</Text>
            <TouchableOpacity onPress={() => changeBeside(host, null)} accessibilityRole="button" accessibilityLabel={`Close ${beside.title}`}
              hitSlop={8} style={[styles.close, { minWidth: targetSize, minHeight: targetSize }]} testID="context-close">
              <Icon name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={styles.fill}>
          {/* Keyed on what is shown: another artifact is a new screen, a resize or fold is not. */}
          {beside?.screen === 'Widget' ? <BesideWidget key={(beside.params as { instanceId: string }).instanceId} instanceId={(beside.params as { instanceId: string }).instanceId} host={host} />
            : beside ? <RouteHost key={`${beside.screen}-${JSON.stringify(beside.params ?? {})}`} content={beside} host={host} />
            : kind === 'chat' ? <ChatContext host={host} />
              : <ScrollView contentContainerStyle={styles.content}><BesideChoices host={host} /></ScrollView>}
        </View>
      </View>
    </InBesidePane.Provider>
  );
};

/** The small "Open beside" button over a document or tool when the window has room for a second pane. */
export const OpenBesideButton: React.FC = () => {
  const { colors, shadows } = useTheme();
  const { targetSize } = useShell();
  const host = useWorkspaceHostId() ?? 'default';
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open something beside this" testID="open-beside"
        onPress={() => setOpen(true)}
        style={[styles.fab, shadows.medium, { backgroundColor: colors.surface, borderColor: colors.border, minHeight: targetSize, minWidth: targetSize }]}>
        <Icon name="columns" size={18} color={colors.primary} />
        <Text style={[styles.rowText, { color: colors.primary }]}>Open beside</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={[styles.scrim, { backgroundColor: colors.overlay }]} onPress={() => setOpen(false)} accessibilityLabel="Close" accessibilityRole="button">
          <Pressable style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress}>
            <BesideChoices host={host} onPicked={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  content: { padding: SPACING.md, gap: SPACING.sm },
  choices: { gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.h3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 48 },
  rowText: { ...TYPOGRAPHY.body },
  hint: { ...TYPOGRAPHY.bodySmall },
  reader: { minHeight: 320 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: SPACING.md, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  close: { alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', right: SPACING.lg, bottom: SPACING.lg, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: 24, borderWidth: 1 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.lg },
  sheet: { width: '100%', maxWidth: 480, borderRadius: 16, borderWidth: 1, padding: SPACING.lg },
});

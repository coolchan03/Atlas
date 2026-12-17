/**
 * The Windows app's optional right-hand inspector: whatever is docked beside the chat, then the open chat's project (its files,
 * pinned notes and artifacts), recent artifacts when there is no project, and the jobs that are running. Everything here opens
 * the screen that already shows it; the inspector keeps no data of its own. A protected project shows nothing until it is
 * unlocked. The app works the same with the inspector hidden (View > Inspector, Ctrl+Alt+B).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useShellPrefs } from '../design/shellPrefs';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { useArtifacts } from '../artifacts/store';
import { usePins } from '../pins/store';
import { projectPinnedItems } from '../projects/projectPinnedItems';
import { displayTitle, isActive, progressPercent, useTasks } from '../tasks/taskRegistry';
import { go } from '../shell/destinations';
import { ragService } from '../services/rag';
import { showTab } from './workspaceActions';
import { presentItem, useWorkspacePresentation } from './workspacePresentation';
import { PresentedContent } from './PresentedContent';
import { useCurrentRoute } from './useCurrentRoute';

const MAX_FILES = 12;
const MAX_RECENT = 5;

function Section({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section} testID={testID}>
      <Text style={[styles.heading, { color: colors.textMuted }]}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ icon, label, detail, onPress, testID }: { icon: string; label: string; detail?: string; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={testID}
      style={({ pressed }) => [styles.row, { minHeight: SIZES.pointerTarget }, pressed && { backgroundColor: colors.surfaceHover }]}>
      <Icon name={icon} size={SIZES.icon.sm - 2} color={colors.textMuted} />
      <Text numberOfLines={1} style={[styles.text, { color: colors.text }]}>{label}</Text>
      {detail ? <Text numberOfLines={1} style={[styles.meta, { color: colors.textMuted }]}>{detail}</Text> : null}
    </Pressable>
  );
}

/** The project files of the open chat's project, read from the knowledge base when the project changes. */
function useProjectFiles(projectId: string | undefined): Array<{ id: number; name: string }> {
  const [files, setFiles] = useState<Array<{ id: number; name: string }>>([]);
  useEffect(() => {
    let live = true;
    setFiles([]);
    if (!projectId) return undefined;
    ragService.getDocumentsByProject(projectId)
      .then((docs) => { if (live) setFiles(docs.slice(0, MAX_FILES).map((d) => ({ id: d.id, name: d.name }))); })
      .catch(() => { if (live) setFiles([]); });
    return () => { live = false; };
  }, [projectId]);
  return files;
}

export const DesktopInspector: React.FC<{ width: number }> = ({ width }) => {
  const { colors } = useTheme();
  const route = useCurrentRoute();
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  const artifacts = useArtifacts((s) => s.artifacts);
  const pins = usePins((s) => s.pins);
  const tasks = useTasks((s) => s.tasks);
  const docked = useWorkspacePresentation((s) => s.docked);
  const setDocked = useWorkspacePresentation((s) => s.setDocked);
  const setInspectorOpen = useShellPrefs((s) => s.setInspectorOpen);

  const onChat = route?.name === 'Chat';
  const chat = onChat ? conversations.find((c) => c.id === activeConversationId) : undefined;
  const project = chat?.projectId ? projects.find((p) => p.id === chat.projectId) : undefined;
  const locked = !!project?.pinVerifier && !isProtectedProjectUnlocked(project.id);
  const files = useProjectFiles(project && !locked ? project.id : undefined);
  const pinned = useMemo(
    () => (project && !locked ? projectPinnedItems(project.id, { pins, artifacts }, { conversations, projects }) : []),
    [project, locked, pins, artifacts, conversations, projects],
  );
  const running = tasks.filter(isActive);
  const recent = project ? [] : [...artifacts].sort((a, b) => (b.revisions.at(-1)?.createdAt ?? 0) - (a.revisions.at(-1)?.createdAt ?? 0)).slice(0, MAX_RECENT);
  const empty = !docked && !project && !running.length && !recent.length;

  return (
    <View style={[styles.panel, { width, backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityLabel="Inspector" testID="desktop-inspector">
      <View style={[styles.header, { borderColor: colors.border, minHeight: SIZES.tabStrip }]}>
        <Text style={[styles.title, { color: colors.text }]}>Inspector</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Hide the inspector" onPress={() => setInspectorOpen(false)} hitSlop={6} testID="desktop-inspector-close">
          <Icon name="x" size={SIZES.icon.sm} color={colors.textMuted} />
        </Pressable>
      </View>
      {docked ? (
        <View style={[styles.docked, { borderColor: colors.border }]} testID="desktop-inspector-docked">
          <View style={styles.dockedHeader}>
            <Text numberOfLines={1} style={[styles.text, { color: colors.text }]}>{docked.title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Expand" onPress={() => presentItem(docked, 'expanded')} hitSlop={6}>
              <Icon name="maximize-2" size={SIZES.icon.sm - 2} color={colors.textMuted} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Undock" onPress={() => setDocked(null)} hitSlop={6} testID="desktop-inspector-undock">
              <Icon name="x-square" size={SIZES.icon.sm - 2} color={colors.textMuted} />
            </Pressable>
          </View>
          <PresentedContent item={docked} />
        </View>
      ) : null}
      <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
        {project ? (
          <Section title="Project" testID="desktop-inspector-project">
            <Row icon="folder" label={locked ? 'Protected project' : project.name} onPress={() => go('ProjectDetail', { projectId: project.id })} />
            {locked ? <Text style={[styles.meta, { color: colors.textMuted }]}>Unlock the project to see its files here.</Text> : null}
            {files.map((f) => (
              <Row key={f.id} icon="file-text" label={f.name} testID={`desktop-inspector-file-${f.id}`}
                onPress={() => showTab({ kind: 'document', id: `${project.id}/${f.id}`, title: f.name, params: { projectId: project.id, docId: f.id, name: f.name } })} />
            ))}
            {pinned.map((p) => (
              <Row key={`${p.kind}-${p.id}`} icon={p.kind === 'artifact' ? 'layers' : 'bookmark'} label={p.title} detail={p.detail}
                onPress={() => (p.kind === 'artifact' ? showTab({ kind: 'artifact', id: p.id }) : p.conversationId && showTab({ kind: 'chat', id: p.conversationId }))} />
            ))}
          </Section>
        ) : null}
        {recent.length ? (
          <Section title="Recent artifacts" testID="desktop-inspector-artifacts">
            {recent.map((a) => <Row key={a.id} icon="layers" label={a.title} onPress={() => showTab({ kind: 'artifact', id: a.id })} />)}
          </Section>
        ) : null}
        {running.length ? (
          <Section title="Running" testID="desktop-inspector-tasks">
            {running.map((t) => {
              const pct = progressPercent(t);
              return <Row key={t.id} icon="loader" label={displayTitle(t)} detail={pct === null ? t.stage ?? t.status : `${pct}%`} onPress={() => go('TaskCenter')} />;
            })}
          </Section>
        ) : null}
        {empty ? (
          <Text style={[styles.meta, { color: colors.textMuted }]} testID="desktop-inspector-empty">
            Open a chat in a project to see its files here, or dock code and artifacts beside the chat from their right-click menu.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  panel: { borderLeftWidth: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md, borderBottomWidth: 1 },
  title: { ...TYPOGRAPHY.body },
  docked: { flex: 1, borderBottomWidth: 1 },
  dockedHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingTop: SPACING.sm },
  fill: { flex: 1 },
  content: { padding: SPACING.sm, gap: SPACING.md },
  section: { gap: 2 },
  heading: { ...TYPOGRAPHY.meta, paddingHorizontal: SPACING.sm, paddingBottom: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.sm, borderRadius: 4 },
  text: { ...TYPOGRAPHY.body, flex: 1 },
  meta: { ...TYPOGRAPHY.meta, flexShrink: 0, paddingHorizontal: SPACING.sm },
});

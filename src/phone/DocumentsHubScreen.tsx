/**
 * Documents (phone, from More): asking about a file, the document tools, and each project's documents. Documents live in
 * projects, so this page is the way into them without opening each project first.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { DestinationList, type Destination } from '../shell/DestinationList';
import { go } from '../shell/destinations';
import { useProjectStore } from '../stores/projectStore';
import { shownOnly } from '../platform/featureSupport';

const TOOLS = [
  { id: 'ask', screen: 'AskDocument', icon: 'help-circle', title: 'Ask about a document', description: 'Pick a file and ask questions; answers quote the page' },
  { id: 'documents-workspace', screen: 'DocumentsWorkspace', icon: 'file-text', title: 'Document tools', description: 'Write and edit documents, fill PDF forms, make slide decks and browse a database' },
  { id: 'folders', screen: 'FolderHelper', icon: 'folder', title: 'Folder helper', description: 'Ask about the files in a folder, or tidy it' },
  { id: 'artifacts', screen: 'Artifacts', icon: 'layers', title: 'Artifacts', description: 'Documents, code and widgets you made in chats' },
];

export const DocumentsHubScreen: React.FC = () => {
  const { colors } = useTheme();
  const projects = useProjectStore((s) => s.projects);
  const tools: Destination[] = shownOnly(TOOLS, (t) => t.screen).map((t) => ({ ...t, onPress: () => go(t.screen) }));
  const byProject: Destination[] = [...projects]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((p) => ({ id: `project-${p.id}`, title: p.name, description: 'Project documents', icon: 'folder', onPress: () => go('KnowledgeBase', { projectId: p.id }) }));
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Documents" />
      <ScrollView contentContainerStyle={styles.content} testID="documents-hub">
        <DestinationList heading="Work with a file" items={tools} />
        {byProject.length
          ? <DestinationList heading="In your projects" items={byProject} testID="documents-projects" />
          : <Text style={[styles.note, { color: colors.textSecondary }]}>Documents you add to a project show here, grouped by project.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg },
  note: { ...TYPOGRAPHY.body },
});

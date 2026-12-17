/**
 * Existing screens offered in the Tools library as utilities. Each one keeps its own screen (the widget host's
 * standalone presentation opens that route), and gets a small inline card so it can be pinned to Home or a project.
 * Nothing here is a second copy of a tool: the card only describes the tool and opens it.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, SIZES, radius } from '../design/tokens';
import { go } from '../shell/destinations';
import { isScreenShown } from '../platform/featureSupport';
import { databaseBrowserAvailable } from '../database/dbClient';
import { registerWidget, getWidget } from '../widgets/host/registry';
import { useWidgetInstances } from '../widgets/host/instances';
import { presentWidget } from '../widgets/host/presenter';
import type { ToolCategory, WidgetDefinition, WidgetViewProps } from '../widgets/host/types';

export interface AppUtility { route: string; title: string; description: string; icon: string; category: ToolCategory; windowsOnly?: boolean }

export const APP_UTILITIES: AppUtility[] = [
  // System utilities
  { route: 'ModelManager', title: 'Model manager', description: 'Installed models, loading, memory use, storage and troubleshooting', icon: 'cpu', category: 'system' },
  { route: 'MemoryCenter', title: 'Memory and knowledge', description: 'What the assistant remembers, where it came from, and project knowledge', icon: 'database', category: 'system' },
  { route: 'TaskCenter', title: 'Task Center', description: 'Running, queued, finished and failed tasks, with their approvals and errors', icon: 'check-square', category: 'system' },
  { route: 'SelfCheck', title: 'Diagnostics', description: 'Check that models, storage and tools work on this device', icon: 'activity', category: 'system' },
  { route: 'Skills', title: 'Skills', description: 'Step-by-step instructions agents follow, and switch them on or off', icon: 'list', category: 'system' },
  { route: 'Watchers', title: 'Watchers', description: 'Pages, repos, channels and results Atlantis checks for you', icon: 'eye', category: 'system' },
  // Productivity and documents
  { route: 'Artifacts', title: 'Artifacts', description: 'Documents, code and widgets you made, to open, edit and export', icon: 'layers', category: 'productivity' },
  { route: 'PdfForms', title: 'PDF forms', description: 'Fill in a PDF form by hand and save a filled copy', icon: 'file-text', category: 'productivity' },
  { route: 'Journal', title: 'Journal', description: 'A private page for each day', icon: 'edit-3', category: 'productivity' },
  { route: 'TimeCapsule', title: 'Time capsule', description: 'A letter that opens on a date you choose', icon: 'archive', category: 'productivity' },
  { route: 'People', title: 'People', description: 'Who to keep in touch with, what was said, what to do next', icon: 'users', category: 'productivity' },
  { route: 'Jobs', title: 'Job applications', description: 'Company brief, tailored resume, cover letter and follow-ups', icon: 'briefcase', category: 'productivity' },
  { route: 'ResumeTools', title: 'Resume tools', description: 'Tailor a resume or CV to a posting and check it', icon: 'file-text', category: 'productivity' },
  { route: 'Recorder', title: 'Recorder', description: 'Record a conversation and get a transcript with speakers', icon: 'mic', category: 'productivity' },
  { route: 'Presentations', title: 'Presentation Studio', description: 'Make slide decks with templates and export PDF, offline', icon: 'monitor', category: 'productivity' },
  { route: 'Trip', title: 'Trip kit', description: 'Language, money, phrases and packing for a trip', icon: 'briefcase', category: 'productivity' },
  // Coding and development
  { route: 'CodeSandbox', title: 'Code sandbox', description: 'Write JavaScript and run it on this device', icon: 'terminal', category: 'coding' },
  { route: 'CodingRules', title: 'Coding rules', description: 'The rules every coding task in a project follows', icon: 'code', category: 'coding' },
  { route: 'CanvasWidget', title: 'Make a widget', description: 'Describe a widget or pick a starter, then tweak it', icon: 'layers', category: 'coding' },
  { route: 'WidgetDesigner', title: 'Widget designer', description: 'Design a home-screen widget and preview it', icon: 'layout', category: 'coding' },
  // Finance and calculations
  { route: 'MyPractice', title: 'My practice', description: 'Clients, deadlines, time, invoices, letters and pricing', icon: 'clipboard', category: 'finance' },
  { route: 'Formula', title: 'Formula helper', description: 'Try a spreadsheet formula on your rows', icon: 'percent', category: 'finance' },
  { route: 'FieldCalc', title: 'Field calculator', description: 'Distances, water, fuel and unit conversions offline', icon: 'hash', category: 'finance' },
  { route: 'Currency', title: 'Currency', description: 'Convert money with saved rates, offline', icon: 'dollar-sign', category: 'finance' },
  // Research and information
  { route: 'QuickAnswer', title: 'Quick answer', description: 'A short answer from the web, with sources', icon: 'zap', category: 'research' },
  { route: 'AskDocument', title: 'Ask a document', description: 'Questions about one long file, answered from its passages', icon: 'file-text', category: 'research' },
  { route: 'AskNotes', title: 'Ask my notes', description: 'Questions about your journal, chats, recordings and trips', icon: 'search', category: 'research' },
  { route: 'LongRun', title: 'Long run', description: 'Many documents, one job, worked through while you are away', icon: 'layers', category: 'research' },
  { route: 'Maps', title: 'Maps', description: 'Offline maps and saved places', icon: 'map', category: 'research' },
  { route: 'Translator', title: 'Translator', description: 'Translate text and speech offline', icon: 'globe', category: 'research' },
  { route: 'LiteratureReview', title: 'Literature reviews', description: 'Papers side by side, gaps, and APA references', icon: 'book-open', category: 'research' },
  { route: 'LookUp', title: 'Look up a picture', description: 'Box part of a screenshot or photo to ask about it or copy its text', icon: 'crop', category: 'research' },
  { route: 'LearningPath', title: 'Learning path', description: 'A week-by-week plan for a goal, with checkpoints', icon: 'map', category: 'research' },
  { route: 'Roundtable', title: 'Roundtable', description: 'Roles debate, work a problem or attack your plan', icon: 'message-circle', category: 'research' },
  // Files and data
  { route: 'FolderHelper', title: 'Folder helper', description: 'Ask about the files in a folder, or tidy it (nothing is deleted)', icon: 'folder', category: 'files' },
  { route: 'Database', title: 'Database browser', description: 'Open a SQLite file and read its tables', icon: 'database', category: 'files', windowsOnly: true },
  { route: 'OfflineLibrary', title: 'Offline library', description: 'Downloaded books and encyclopedias, searchable offline', icon: 'book-open', category: 'files' },
  // Media
  { route: 'MusicStudio', title: 'Music Studio', description: 'Pick a style and a small band plays an original tune', icon: 'music', category: 'media' },
  { route: 'PhotoStudio', title: 'Photo studio', description: 'A narrator for any photo, a time machine, and sketch to picture', icon: 'camera', category: 'media' },
  { route: 'Gallery', title: 'Image gallery', description: 'Pictures you made', icon: 'image', category: 'media' },
  { route: 'Radio', title: 'AI radio', description: 'Endless songs with poems read over them', icon: 'radio', category: 'media' },
];

export const appUtilityId = (route: string): string => `app:${route}`;

/** Why a utility can't open here, if it can't. */
export function utilityUnavailable(u: AppUtility): string | undefined {
  if (u.windowsOnly && !databaseBrowserAvailable()) return 'Needs the Windows app';
  if (!isScreenShown(u.route)) return 'Not part of this version of the app';
  return undefined;
}

/** The inline card a pinned utility shows: what it does, and a button that opens it. */
const LauncherCard: React.FC<WidgetViewProps<Record<string, never>>> = ({ instanceId }) => {
  const { colors, shape } = useTheme();
  const instance = useWidgetInstances((s) => s.instances[instanceId]);
  const def = instance ? getWidget(instance.widgetId) : undefined;
  if (!instance || !def) return null;
  return (
    <View style={styles.card}>
      <Text style={[styles.desc, { color: colors.textSecondary }]}>{def.description}</Text>
      <TouchableOpacity testID={`launch-${instance.widgetId}`} accessibilityRole="button" accessibilityLabel={`Open ${def.title}`}
        onPress={() => presentWidget(instance, go)} style={[styles.open, { backgroundColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
        <Icon name="external-link" size={SIZES.icon.sm} color={colors.background} />
        <Text style={[styles.openText, { color: colors.background }]}>Open {def.title}</Text>
      </TouchableOpacity>
    </View>
  );
};

export function utilityWidget(u: AppUtility): WidgetDefinition<Record<string, never>> {
  return {
    id: appUtilityId(u.route), title: u.title, description: u.description, icon: u.icon, category: u.category,
    kind: 'utility', presentations: ['inline', 'standalone'], initialState: () => ({}), component: LauncherCard,
    route: { name: u.route }, unavailable: () => utilityUnavailable(u),
  };
}

let registered = false;
export function registerAppUtilities(): void {
  if (registered) return;
  registered = true;
  for (const u of APP_UTILITIES) registerWidget(utilityWidget(u));
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  desc: { ...TYPOGRAPHY.bodySmall },
  open: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md },
  openText: { ...TYPOGRAPHY.label },
});

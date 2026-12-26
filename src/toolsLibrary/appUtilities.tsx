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
import { currentTarget, featureAvailability, type BuildTarget } from '../platform/featureSupport';
import { databaseBrowserAvailable } from '../database/dbClient';
import { registerWidget, getWidget } from '../widgets/host/registry';
import { useWidgetInstances } from '../widgets/host/instances';
import { presentWidget } from '../widgets/host/presenter';
import type { ToolCategory, WidgetDefinition, WidgetViewProps } from '../widgets/host/types';

export interface AppUtility { route: string; title: string; description: string; icon: string; category: ToolCategory; windowsOnly?: boolean }

export const APP_UTILITIES: AppUtility[] = [
  // System utilities
  { route: 'ModelManager', title: 'Models', description: 'Model manager: load, unload, test, set the tool budget, import models and free space in the Models hub', icon: 'cpu', category: 'system' },
  { route: 'MemoryCenter', title: 'Memory and knowledge', description: 'What the assistant remembers, where it came from, and project knowledge', icon: 'database', category: 'system' },
  { route: 'WorkCenter', title: 'Work center', description: 'All running, waiting, blocked, failed and finished work in one place, with approvals, outputs and device capability details', icon: 'activity', category: 'system' },
  { route: 'TaskCenter', title: 'Task Center', description: 'Running, queued, finished and failed tasks, with their approvals and errors', icon: 'check-square', category: 'system' },
  { route: 'SelfCheck', title: 'Diagnostics', description: 'Check that models, storage and tools work on this device', icon: 'activity', category: 'system' },
  { route: 'Skills', title: 'Skills', description: 'Step-by-step instructions agents follow, and switch them on or off', icon: 'list', category: 'system' },
  { route: 'Approvals', title: 'Approvals', description: 'Actions waiting for your yes', icon: 'check-circle', category: 'system' },
  { route: 'AgentActivity', title: 'Agent activity', description: 'What your agents did and are doing', icon: 'activity', category: 'system' },
  { route: 'AndroidAgentMode', title: 'Android agent mode', description: 'Agent jobs on this phone with progress, checkpoints, Stop and Resume, and honest limits', icon: 'smartphone', category: 'system' },
  { route: 'SyncConflict', title: 'Sync conflict resolution', description: 'Compare two versions side by side and choose which to keep or merge', icon: 'git-merge', category: 'system' },
  { route: 'ModelCompare', title: 'Compare models', description: 'Run the same fixed prompts on two local models and compare speed, memory and errors', icon: 'columns', category: 'system' },
  { route: 'ConnectionsAutomation', title: 'Connections & automation', description: 'MCP servers, APIs and hooks in one place, grouped by what they need', icon: 'plug', category: 'system' },
  { route: 'DownloadManager', title: 'Downloads', description: 'Model and file downloads in progress', icon: 'download', category: 'system' },
  { route: 'Telegram', title: 'Telegram', description: 'Reach Atlantis from your phone and approve actions there', icon: 'send', category: 'system' },
  { route: 'Channels', title: 'Chat channels', description: 'Answer from Discord, Slack, WhatsApp and Signal with plain text', icon: 'message-square', category: 'system' },
  { route: 'Hooks', title: 'Hooks', description: 'Shell commands that run before or after tool calls and when chats start or end', icon: 'anchor', category: 'system' },
  { route: 'MemoryProvider', title: 'Memory provider', description: 'Where remembered facts are saved: on this device, Mem0, Supermemory or a custom server', icon: 'cloud', category: 'system' },
  { route: 'BackupServers', title: 'Failover servers and API keys', description: 'Backup remote AI servers and API key pools for provider fallback (not chat or file backups). Also in Models > Failover & API keys', icon: 'repeat', category: 'system' },
  { route: 'SandboxBackend', title: 'Code sandbox', description: 'Choose where run_code runs JavaScript and Python: on this device, Docker or SSH', icon: 'box', category: 'system' },
  { route: 'SshHosts', title: 'SSH hosts', description: 'Saved remote computers for SSH commands and SFTP file transfer', icon: 'terminal', category: 'system' },
  { route: 'LocalApi', title: 'Local API', description: 'Let other programs on this Windows PC use the active model', icon: 'terminal', category: 'system' },
  { route: 'CallSetup', title: 'Voice call settings', description: 'Hands-free calls, camera and speech settings', icon: 'phone', category: 'system' },
  { route: 'TeachList', title: 'Teach the AI', description: 'Subjects you are teaching the assistant', icon: 'user-check', category: 'system' },
  { route: 'Learning', title: 'AI learning history', description: 'What the assistant learned and the evidence for it', icon: 'trending-up', category: 'system' },
  { route: 'LearningMemory', title: 'Learning & memory', description: 'AI learning history and Teach the AI in one hub', icon: 'book-open', category: 'learning' },
  { route: 'LearningReliability', title: 'Learning reliability', description: 'Mistakes, reviews and how accurate learned facts are', icon: 'shield', category: 'system' },
  { route: 'Watchers', title: 'Watchers', description: 'Pages, repos, channels and results Atlantis checks for you', icon: 'eye', category: 'system' },
  // Productivity and documents
  { route: 'Artifacts', title: 'Artifacts', description: 'Documents, code and widgets you made, to open, edit and export', icon: 'layers', category: 'productivity' },
  { route: 'Journal', title: 'Journal', description: 'A private page for each day', icon: 'edit-3', category: 'productivity' },
  { route: 'TimeCapsule', title: 'Time capsule', description: 'A letter that opens on a date you choose', icon: 'archive', category: 'productivity' },
  { route: 'People', title: 'People', description: 'Who to keep in touch with, what was said, what to do next', icon: 'users', category: 'productivity' },
  { route: 'Jobs', title: 'Job applications', description: 'Company brief, tailored resume, cover letter and follow-ups', icon: 'briefcase', category: 'productivity' },
  { route: 'ResumeTools', title: 'Resume tools', description: 'Tailor a resume or CV to a posting and check it', icon: 'file-text', category: 'productivity' },
  { route: 'Recorder', title: 'Recorder', description: 'Record a conversation and get a transcript with speakers', icon: 'mic', category: 'productivity' },
  { route: 'Trip', title: 'Trip kit', description: 'Language, money, phrases and packing for a trip', icon: 'briefcase', category: 'productivity' },
  { route: 'Workflows', title: 'Multi-step helpers', description: 'Bank statements, recipes, splitting a bill and other step-by-step jobs', icon: 'list', category: 'productivity' },
  { route: 'Schedule', title: 'Scheduled tasks', description: 'Reminders and tasks that run later or on repeat', icon: 'clock', category: 'productivity' },
  { route: 'Pins', title: 'Saved pins', description: 'Answers and messages you pinned', icon: 'bookmark', category: 'productivity' },
  { route: 'Teams', title: 'Teams', description: 'Two or more agents work a job together and review each other', icon: 'users', category: 'productivity' },
  { route: 'FieldGuides', title: 'Stitching and knitting', description: 'Step-by-step craft guides', icon: 'scissors', category: 'productivity' },
  // Coding and development
  { route: 'CodeWorkspace', title: 'Code workspace', description: 'Code editor, code sandbox, coding rules and the GitHub how-to steps in one place', icon: 'code', category: 'coding' },
  { route: 'WidgetStudio', title: 'Widgets', description: 'Make a widget or design a home-screen widget', icon: 'layout', category: 'coding' },
  { route: 'GitHub', title: 'GitHub', description: 'Connect a token, choose the repos Atlantis may use, and see the how-to steps', icon: 'github', category: 'coding' },
  // Finance and calculations
  { route: 'Statistics', title: 'Statistics', description: 'Fit a regression, check residuals and export results', icon: 'trending-up', category: 'finance' },
  { route: 'Formula', title: 'Formula helper', description: 'Try a spreadsheet formula on your rows', icon: 'percent', category: 'finance' },
  { route: 'FieldCalc', title: 'Field calculator', description: 'Distances, water, fuel and unit conversions offline', icon: 'hash', category: 'finance' },
  { route: 'Currency', title: 'Currency', description: 'Convert money with saved rates, offline', icon: 'dollar-sign', category: 'finance' },
  // Research and information
  { route: 'QuickAnswer', title: 'Quick answer', description: 'A short answer from the web, with sources', icon: 'zap', category: 'research' },
  { route: 'HypothesisLab', title: 'Hypothesis Lab', description: 'Write a hypothesis first, import data, run a walk-forward baseline and keep a paper-only ledger', icon: 'trending-up', category: 'research' },
  { route: 'AskDocument', title: 'Ask a document', description: 'Questions about one long file, answered from its passages', icon: 'file-text', category: 'research' },
  { route: 'AskNotes', title: 'Ask my notes', description: 'Questions about your journal, chats, recordings and trips', icon: 'search', category: 'research' },
  { route: 'LongRun', title: 'Long run', description: 'Many documents, one job, worked through while you are away', icon: 'layers', category: 'research' },
  { route: 'Maps', title: 'Maps', description: 'Offline maps and saved places', icon: 'map', category: 'research' },
  { route: 'Translator', title: 'Translator', description: 'Translate text and speech offline', icon: 'globe', category: 'research' },
  { route: 'LiteratureReview', title: 'Literature reviews', description: 'Papers side by side, gaps, and APA references', icon: 'book-open', category: 'research' },
  { route: 'LookUp', title: 'Look up a picture', description: 'Box part of a screenshot or photo to ask about it or copy its text', icon: 'crop', category: 'research' },
  { route: 'LearningPath', title: 'Learning path', description: 'A week-by-week plan for a goal, with checkpoints', icon: 'map', category: 'research' },
  { route: 'Roundtable', title: 'Roundtable', description: 'Roles debate, work a problem or attack your plan', icon: 'message-circle', category: 'research' },
  { route: 'Browser', title: 'Browser', description: 'Open a website, or let an agent read and use it', icon: 'globe', category: 'research' },
  { route: 'Ontology', title: 'People, projects and places', description: 'How the people, projects and places in your notes connect', icon: 'share-2', category: 'research' },
  { route: 'DrugReference', title: 'Drug reference', description: 'Medicine labels, uses and warnings, offline', icon: 'plus-square', category: 'research' },
  // Learning and languages
  { route: 'Language', title: 'Learn a language', description: 'Lessons, words and practice for a new language', icon: 'globe', category: 'learning' },
  { route: 'Topics', title: 'Learn a topic', description: 'Lessons, quizzes and exam practice on any subject', icon: 'book', category: 'learning' },
  { route: 'TeachBack', title: 'Teach it back', description: 'Explain a topic and hear what you missed', icon: 'refresh-cw', category: 'learning' },
  { route: 'Planner', title: 'Study planner', description: 'A day-by-day plan up to an exam date', icon: 'calendar', category: 'learning' },
  { route: 'Learn', title: 'Learn', description: 'Study planner, exam prep, tutor, practice and languages in one hub', icon: 'book', category: 'learning' },
  { route: 'VisualNovel', title: 'Story lessons', description: 'Short branching stories with a guide that ask real questions and schedule review', icon: 'book-open', category: 'learning' },
  { route: 'ExamMaterials', title: 'Exam materials', description: 'Openly licensed study sources, your own documents and links to the exam tools', icon: 'file-text', category: 'learning' },
  { route: 'CpaPrep', title: 'CPA exam preparation', description: 'Practice for each part of the CPA exam', icon: 'award', category: 'learning' },
  { route: 'Rubric', title: 'Rubric and marking', description: 'Mark an essay or assignment against a rubric', icon: 'check-circle', category: 'learning' },
  { route: 'WordBook', title: 'Word book', description: 'Words you saved while learning a language', icon: 'bookmark', category: 'learning' },
  { route: 'Phrases', title: 'Phrase trainer', description: 'Practice travel phrases out loud', icon: 'message-square', category: 'learning' },
  { route: 'VacationBasics', title: 'Trip phrase planner', description: 'The basic phrases for a trip, planned day by day', icon: 'map-pin', category: 'learning' },
  // Outdoors and sensors
  { route: 'Compass', title: 'Compass', description: 'Which way is north', icon: 'compass', category: 'outdoors' },
  { route: 'Trail', title: 'Trail', description: 'Record a walk and find the way back to the start', icon: 'navigation', category: 'outdoors' },
  { route: 'StormWatch', title: 'Storm watch', description: 'Falling air pressure and what weather it may bring', icon: 'cloud-rain', category: 'outdoors' },
  { route: 'Pedometer', title: 'Pedometer', description: 'Steps walked today', icon: 'trending-up', category: 'outdoors' },
  { route: 'NoiseMeter', title: 'Noise meter', description: 'How loud it is around you', icon: 'volume-1', category: 'outdoors' },
  { route: 'MetalDetector', title: 'Metal detector', description: 'Find metal with the phone\'s magnetic sensor', icon: 'disc', category: 'outdoors' },
  { route: 'Sensors', title: 'Sensors', description: 'GPS, pressure, light and motion readings', icon: 'cpu', category: 'outdoors' },
  { route: 'SurvivalManual', title: 'Survival manual', description: 'First aid, water, shelter and fire, offline', icon: 'book', category: 'outdoors' },
  { route: 'DocumentsWorkspace', title: 'Documents', description: 'Document editor, PDF forms, slide decks and the database browser in one place', icon: 'file-text', category: 'productivity' },
  { route: 'DocumentsData', title: 'Documents & data', description: 'Documents, document editor, CSV editor, slide decks, versions, PDF forms and the database browser', icon: 'file-text', category: 'productivity' },
  // Files and data
  { route: 'Knowledge', title: 'Knowledge base', description: 'Documents and notes to ask about and practice from', icon: 'archive', category: 'files' },
  { route: 'FolderHelper', title: 'Folder helper', description: 'Ask about the files in a folder, or tidy it (nothing is deleted)', icon: 'folder', category: 'files' },
  { route: 'OfflineLibrary', title: 'Offline library', description: 'Downloaded books and encyclopedias, searchable offline', icon: 'book-open', category: 'files' },
  { route: 'KnowledgeLibrary', title: 'Knowledge & library', description: 'Knowledge base and offline library in one hub', icon: 'book-open', category: 'files' },
  { route: 'FilesFolders', title: 'Files & folders', description: 'Files helper and folder helper in one hub', icon: 'folder', category: 'files' },
  // Media and games
  { route: 'ReadAloud', title: 'Read aloud', description: 'Listen to a document or any text', icon: 'volume-2', category: 'media' },
  { route: 'VoiceLab', title: 'Voice lab', description: 'Make and test voices for reading aloud', icon: 'mic', category: 'media' },
  { route: 'ScoreEditor', title: 'Music score editor', description: 'Write and edit sheet music', icon: 'edit', category: 'media' },
  { route: 'DailyBrief', title: 'Daily briefing', description: 'A short news podcast on the topics you pick', icon: 'sunrise', category: 'media' },
  { route: 'OfflineFeed', title: 'Offline feed', description: 'Posts and channels made on this device', icon: 'rss', category: 'media' },
  { route: 'GameSheets', title: 'Game sheets and dice', description: 'Tabletop character sheets and dice rolls. Hidden from the main list by default; the Game Master uses sheets in chat, and you can show this tool under Hidden tools', icon: 'box', category: 'media' },
  { route: 'MusicStudio', title: 'Music Studio', description: 'Pick a style and a small band plays an original tune', icon: 'music', category: 'media' },
  { route: 'PhotoStudio', title: 'Photo studio', description: 'A narrator for any photo, a time machine, and sketch to picture', icon: 'camera', category: 'media' },
  { route: 'Gallery', title: 'Image gallery', description: 'Pictures you made', icon: 'image', category: 'media' },
  { route: 'Radio', title: 'AI radio', description: 'Endless songs with poems read over them', icon: 'radio', category: 'media' },
];

export const appUtilityId = (route: string): string => `app:${route}`;

/** Why a utility can't open here, if it can't. `needs-setup` utilities stay listed; their screen explains what is missing. */
export function utilityUnavailable(u: AppUtility, target: BuildTarget = currentTarget()): string | undefined {
  if (u.windowsOnly && !databaseBrowserAvailable()) return 'Needs the Windows app';
  const availability = featureAvailability(u.route, target);
  return availability.status === 'unavailable' ? availability.reason : undefined;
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

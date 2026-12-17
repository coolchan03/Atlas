import React from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { useTheme, useThemedStyles } from '../../theme';
import { createStyles } from './styles';
import { startCodingChat } from '../../chats/startCodingChat';
import { databaseBrowserAvailable } from '../../database/dbClient';
import { lastCodingProject, openResumedCoding } from '../../coding/resumeCodingProject';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { shownOnly } from '../../platform/featureSupport';

/** Home tiles for the offline tools: the feed, the coding rules, a learning path and resume tools. */
export const TOOLS = [
  { screen: 'OfflineFeed', icon: 'rss', title: 'Offline feed', meta: 'Channels, posts and comment threads in the style of a forum site, all written on the phone. Tap Random feed to start', id: 'home-offline-feed' },
  { screen: 'Jobs', icon: 'briefcase', title: 'Job applications', meta: 'Paste a posting: company brief, tailored resume, cover letter, mock interview and follow-ups', id: 'home-jobs' },
  { screen: 'MyPractice', icon: 'clipboard', title: 'My practice', meta: 'Clients, deadlines, logged time and invoices, intake lists, letters and pricing', id: 'home-my-practice' },
  { screen: 'FolderHelper', icon: 'folder', title: 'Folder helper', meta: 'Ask about the files in a folder, or tidy it into folders (nothing is deleted)', id: 'home-folders' },
  { screen: 'QuickAnswer', icon: 'zap', title: 'Quick answer', meta: 'Searches the web first and answers in a few sentences with sources', id: 'home-quick' },
  { screen: 'LookUp', icon: 'crop', title: 'Look up a picture', meta: 'Circle part of a screenshot or photo to ask about it, or select and copy its text', id: 'home-lookup' },
  { screen: 'PdfForms', icon: 'file-text', title: 'PDF forms', meta: 'Fill in a PDF form by hand or from a chat and save a filled copy', id: 'home-pdf-forms' },
  { screen: 'Watchers', icon: 'eye', title: 'Watchers', meta: 'Everything Atlantis watches: pages, repos, channels and company results', id: 'home-watchers' },
  { screen: 'CanvasWidget', icon: 'layers', title: 'Make a widget', meta: 'Describe it or pick a starter, then tweak it', id: 'home-canvas-widget' },
  { screen: 'WidgetDesigner', icon: 'layout', title: 'Widget designer', meta: 'Design your own home-screen widget: pick what it shows, the colors and the background, and preview it here', id: 'home-widget-designer' },
  { screen: 'CodingRules', icon: 'code', title: 'Coding rules', meta: 'The rules every coding task in a project follows', id: 'home-coding-rules' },
  { screen: 'CodeSandbox', icon: 'terminal', title: 'Code sandbox', meta: 'Write JavaScript and run it on this phone', id: 'home-code-sandbox' },
  { action: 'coding-chat', icon: 'code', title: 'Coding chat', meta: 'A chat where every message is a coding task', id: 'home-coding-chat' },
  { screen: 'LearningPath', icon: 'map', title: 'Learning path', meta: 'A week-by-week plan for a goal, with checkpoints', id: 'home-learning-path' },
  { screen: 'ResumeTools', icon: 'file-text', title: 'Resume tools', meta: 'Upload a resume or CV, tailor it to a posting, check it', id: 'home-resume-tools' },
  { screen: 'People', icon: 'users', title: 'People', meta: 'Who to keep in touch with, what was said, what to do next', id: 'home-people' },
  { screen: 'Database', icon: 'database', title: 'Database browser', meta: 'Open a SQLite file and read its tables. Read only', id: 'home-database', windowsOnly: true },
  { screen: 'Browser', icon: 'globe', title: 'Browser', meta: 'Log in to a site yourself; watch and allow what Atlantis does on it', id: 'home-browser' },
  // These were on the old Atlas screen; Atlas's workspace now keeps only preparedness and emergency tools.
  { screen: 'AskDocument', icon: 'file-text', title: 'Ask a document', meta: 'Questions about one long file, answered from its passages', id: 'home-ask-document' },
  { screen: 'LongRun', icon: 'layers', title: 'Long run', meta: 'Many documents, one job, worked through while you are away', id: 'home-long-run' },
  { screen: 'AskNotes', icon: 'search', title: 'Ask my notes', meta: 'Questions about your journal, chats, recordings and trips', id: 'home-ask-notes' },
  { screen: 'Journal', icon: 'edit-3', title: 'Journal', meta: 'A private page for each day', id: 'home-journal' },
  { screen: 'TimeCapsule', icon: 'archive', title: 'Time capsule', meta: 'A letter that opens on a date you choose', id: 'home-time-capsule' },
  { screen: 'Trip', icon: 'briefcase', title: 'Trip kit', meta: 'Language, money, phrases and packing for a trip', id: 'home-trip' },
  { screen: 'Formula', icon: 'percent', title: 'Formula helper', meta: 'A spreadsheet formula, tried on your rows', id: 'home-formula' },
  { screen: 'PhotoStudio', icon: 'camera', title: 'Photo studio', meta: 'A narrator for any photo, a time machine, and sketch to picture', id: 'home-photo-studio' },
  { screen: 'Roundtable', icon: 'message-circle', title: 'Roundtable', meta: 'Roles debate, work a problem, attack your plan or teach you', id: 'home-roundtable' },
  { screen: 'Teams', icon: 'users', title: 'Teams', meta: 'Two or more agents review each other in rounds', id: 'home-teams' },
  { screen: 'TeachBack', icon: 'users', title: 'Teach it back', meta: 'Explain a topic and see which key points you missed', id: 'home-teach-back' },
  { screen: 'Radio', icon: 'radio', title: 'AI radio', meta: 'Endless songs with poems read over them', id: 'home-radio' },
] as const;

type ToolTile = { screen?: string; action?: 'coding-chat' | 'resume-coding'; project?: { id: string; name: string }; icon: string; title: string; meta: string; id: string; windowsOnly?: boolean };

/** Opens a tile: a screen, or a new coding chat that is opened straight away. */
function openTile(t: ToolTile, navigation: any): void {
  if (t.action === 'coding-chat') {
    navigation.getParent()?.navigate('Chat', { conversationId: startCodingChat() });
    return;
  }
  if (t.action === 'resume-coding' && t.project) {
    openResumedCoding(t.project.id, t.project.name).catch(() => undefined);
    return;
  }
  if (t.screen) navigation.getParent()?.navigate(t.screen);
}

export const HomeToolTiles: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  const last = lastCodingProject(conversations, projects);
  const resumeTile: ToolTile[] = last ? [{ action: 'resume-coding', project: last, icon: 'rotate-cw', title: `Resume coding: ${last.name}`, meta: 'Opens a coding chat that reads the project and carries on where it stopped', id: 'home-resume-coding' }] : [];
  const tiles: ToolTile[] = shownOnly<ToolTile>([...resumeTile, ...TOOLS], (tile) => tile.screen);
  return (
    <View>
      {tiles.filter((t: ToolTile) => !t.windowsOnly || databaseBrowserAvailable()).map((t) => (
        <AnimatedPressable
          key={t.id}
          style={styles.galleryCard}
          onPress={() => openTile(t, navigation)}
          hapticType="selection"
          testID={t.id}
        >
          <Icon name={t.icon} size={18} color={colors.primary} />
          <View style={styles.galleryCardInfo}>
            <Text style={styles.galleryCardTitle}>{t.title}</Text>
            <Text style={styles.galleryCardMeta}>{t.meta}</Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.textMuted} />
        </AnimatedPressable>
      ))}
    </View>
  );
};

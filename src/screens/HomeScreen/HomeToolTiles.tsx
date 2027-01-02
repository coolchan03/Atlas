import React from 'react';
import { agentModeOffered } from '../../platform/agentScope';
import { Alert, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { useTheme, useThemedStyles } from '../../theme';
import { createStyles } from './styles';
import { startCodingChat } from '../../chats/startCodingChat';
import { startAgentChat } from '../../chats/startAgentChat';
import { lastCodingProject, openResumedCoding } from '../../coding/resumeCodingProject';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { shownOnly } from '../../platform/featureSupport';
import { agentModeSummary } from '../../assistant/agentModeCopy';
import { codingModeSummary } from '../../coding/codingModeCopy';
import { whatToTry } from '../../utils/whatToTry';

/** Home tiles for the offline tools: the feed, the coding rules, a learning path and resume tools. */
export const TOOLS = [
  { screen: 'OfflineFeed', icon: 'rss', title: 'Offline feed', meta: 'Channels, posts and comment threads in the style of a forum site, all written on the phone. Tap Random feed to start', id: 'home-offline-feed' },
  { screen: 'Jobs', icon: 'briefcase', title: 'Job applications', meta: 'Paste a posting: company brief, tailored resume, cover letter, mock interview and follow-ups', id: 'home-jobs' },
  { screen: 'FilesFolders', icon: 'folder', title: 'Files & folders', meta: 'Files helper and folder helper in one hub; tidy a folder without deleting anything', id: 'home-folders' },
  { screen: 'QuickAnswer', icon: 'zap', title: 'Quick answer', meta: 'Searches the web first and answers in a few sentences with sources', id: 'home-quick' },
  { screen: 'LookUp', icon: 'crop', title: 'Look up a picture', meta: 'Circle part of a screenshot or photo to ask about it, or select and copy its text', id: 'home-lookup' },
  { screen: 'DocumentsData', icon: 'file-text', title: 'Documents & data', meta: 'Documents, PDF forms, slide decks, CSV editor and previews in one place', id: 'home-documents-workspace' },
  { screen: 'CodeWorkspace', icon: 'code', title: 'Code workspace', meta: 'Code editor, code sandbox, coding rules and GitHub steps in one place', id: 'home-code-workspace' },
  { screen: 'WidgetStudio', icon: 'layout', title: 'Widgets', meta: 'Make a widget or design a home-screen widget', id: 'home-widgets' },
  { screen: 'Watchers', icon: 'eye', title: 'Watchers', meta: 'Everything Atlantis watches: pages, repos, channels and company results', id: 'home-watchers' },
  { action: 'coding-chat', icon: 'code', title: 'Coding', meta: codingModeSummary(), id: 'home-coding-chat' },
  { action: 'agent-chat', icon: 'cpu', title: 'Agent mode', meta: agentModeSummary(), id: 'home-agent-chat' },
  { screen: 'LearningPath', icon: 'map', title: 'Learning path', meta: 'A week-by-week plan for a goal, with checkpoints', id: 'home-learning-path' },
  { screen: 'ResumeTools', icon: 'file-text', title: 'Resume tools', meta: 'Upload a resume or CV, tailor it to a posting, check it', id: 'home-resume-tools' },
  { screen: 'Browser', icon: 'globe', title: 'Browser', meta: 'Log in to a site yourself; watch and allow what Atlantis does on it', id: 'home-browser' },
  // These were on the old Atlas screen; Atlas's workspace now keeps only preparedness and emergency tools.
  { screen: 'AskDocument', icon: 'file-text', title: 'Ask a document', meta: 'Questions about one long file, answered from its passages', id: 'home-ask-document' },
  { screen: 'LongRun', icon: 'layers', title: 'Long run', meta: 'Many documents, one job, worked through while you are away', id: 'home-long-run' },
  { screen: 'AskNotes', icon: 'search', title: 'Ask my notes', meta: 'Questions about your journal, chats, recordings and trips', id: 'home-ask-notes' },
  { screen: 'Trip', icon: 'briefcase', title: 'Trip kit', meta: 'Language, money, phrases and packing for a trip', id: 'home-trip' },
  { screen: 'Formula', icon: 'percent', title: 'Formula helper', meta: 'A spreadsheet formula, tried on your rows', id: 'home-formula' },
  { screen: 'PhotoStudio', icon: 'camera', title: 'Photo studio', meta: 'A narrator for any photo, a time machine, and sketch to picture', id: 'home-photo-studio' },
  { screen: 'Roundtable', icon: 'message-circle', title: 'Roundtable', meta: 'Roles debate, work a problem, attack your plan or teach you', id: 'home-roundtable' },
  { screen: 'Teams', icon: 'users', title: 'Teams', meta: 'Two or more agents review each other in rounds', id: 'home-teams' },
  { screen: 'TeachBack', icon: 'users', title: 'Teach it back', meta: 'Explain a topic and see which key points you missed', id: 'home-teach-back' },
  { screen: 'Radio', icon: 'radio', title: 'AI radio', meta: 'Endless songs with poems read over them', id: 'home-radio' },
] as const;

type ToolTile = { screen?: string; action?: 'coding-chat' | 'agent-chat' | 'resume-coding'; project?: { id: string; name: string }; icon: string; title: string; meta: string; id: string; windowsOnly?: boolean };

/** Opens a tile: a screen, or a new coding chat that is opened straight away. */
function openTile(t: ToolTile, navigation: any): void {
  const target = navigation.getParent?.() ?? navigation;
  if (t.action === 'coding-chat' || t.action === 'agent-chat') {
    const id = t.action === 'coding-chat' ? startCodingChat() : startAgentChat();
    if (id) target?.navigate?.('Chat', { conversationId: id });
    else target?.navigate?.('ModelsTab', { initialTab: 'text' });
    return;
  }
  if (t.action === 'resume-coding' && t.project) {
    openResumedCoding(t.project.id, t.project.name).catch((error) => Alert.alert('Could not resume coding', whatToTry(error)));
    return;
  }
  if (t.screen) target?.navigate?.(t.screen);
}

export const HomeToolTiles: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  const last = lastCodingProject(conversations, projects);
  const resumeTile: ToolTile[] = last ? [{ action: 'resume-coding', project: last, icon: 'rotate-cw', title: `Resume coding: ${last.name}`, meta: 'Opens a coding chat that reads the project and carries on where it stopped', id: 'home-resume-coding' }] : [];
  const tiles: ToolTile[] = shownOnly<ToolTile>([...resumeTile, ...TOOLS], (tile) => tile.screen)
    .filter((tile) => tile.action !== 'agent-chat' || agentModeOffered());
  return (
    <View>
      {tiles.map((t) => (
        <AnimatedPressable
          key={t.id}
          style={styles.galleryCard}
          onPress={() => openTile(t, navigation)}
          hapticType="selection"
          accessibilityRole="button"
          accessibilityLabel={`${t.title}. ${t.meta}`}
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

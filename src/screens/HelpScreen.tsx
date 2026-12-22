import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useWideLayout } from '../hooks/useWideLayout';
import { agentHelpBody, browserHelpBody } from '../assistant/agentModeCopy';
import { codingHelpBody } from '../coding/codingModeCopy';

const SECTIONS: Array<{ id: string; icon: string; title: string; body: string; screen?: string }> = [
  { id: 'shelly', icon: 'heart', title: 'Meet Shelly', body: 'Atlantis is the app. Shelly is your assistant inside it. Ask Shelly to answer, write, code, plan, study or use tools on this device. When a reply says "I" or offers to do something, that is Shelly. The app name, launcher icon and settings stay Atlantis.' },
  { id: 'start', icon: 'play-circle', title: 'Start here', body: 'Pick a text model in Models. Download one to run everything on this device with no internet, or add a remote server to use a model on your computer. On Home, pick Chat to talk with Shelly, Agent mode to let Shelly use websites (and this computer on Windows), or Coding to build and fix code with the Coder.' },
  { id: 'chats', icon: 'message-circle', title: 'Chats and incognito', body: 'An incognito chat (eye-off icon) is never saved: it is gone when you close it, and it shows a coloured band in the chat. Empty chats are removed automatically when you leave them, start a new chat or open the app. PIN lock and protected projects keep chats sealed.' },
  { id: 'agent', icon: 'cpu', title: 'Agent mode', body: 'Turn on Agent mode in Chat settings. The assistant can then work this computer and the web like a person: use websites and webmail in the browser, look at desktop apps, click, type and press keys (turn on Screen control under Computer access in the chat), run PowerShell commands to organize files or diagnose the PC (Windows app), and use files and code step by step. Every risky step asks you first. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.' },
  { id: 'coding', icon: 'code', title: 'Coding mode', body: 'A coding chat runs with the Coder agent. It reads code, plans big jobs, writes files with coding_task, tests with run_code, run_checks or run_shell, and debugs with debug_code. Reverse engineering is built in: reverse_engineer lists API calls in a HAR file, decodes tokens, turns JSON into types and identifies files; on Windows capture_api runs reverse-api-engineer to capture a site and write a client. For local apps and binaries, connect the REA MCP server (rea mcp) in MCP tool servers.' },
  { id: 'teams', icon: 'users', title: 'Agents together', body: 'Teams lets two or more agents talk in rounds on a project: one writes, the others review, and open findings go back to the author or to you. Roundtable holds role-based group discussions such as mock interviews, a business team or an idea stress test. Open Teams or Roundtable from Home. In a regular chat, if a question fits a specialist such as the chef, accountant or repair helper, Shelly asks that specialist instead of guessing.', screen: 'Teams' },
  { id: 'browser', icon: 'globe', title: 'Websites and browser', body: 'To let Shelly use a real website, open a chat, open Chat settings and turn on Agent mode. Then ask in plain words, for example "Open example.com and click Learn more". Shelly opens the page in the Browser screen or a hidden page, reads it, and asks before each press or form field. Log in to the site yourself in Browser first: Shelly never sees your password. In Browser you can also allow routine presses on one site.' , screen: 'Browser' },
  { id: 'books', icon: 'book-open', title: 'Writing a book', body: 'Talk about the story with Shelly first if you want, in a chat or in a Writing project. When you agree on the story, ask Shelly to write the book, or open the chat menu and press Write a book. A chat outside a project starts a new Writing project from that talk. A project uses its story bible; if the bible has content, the book starts from it and goes straight to the outline, otherwise Shelly writes the bible first from the idea or the project chats. Open the project and press "Write a book from this" under Work on this project, or open Scheduled tasks and use the "Write a book" card to enter a title and idea. The book runs in stages and saves every stage as a project document. In chat you can also ask Shelly to plan chapters or write the next chapter.' , screen: 'Schedule' },
  { id: 'features', icon: 'check-circle', title: 'Feature tests', body: 'Feature tests ask the loaded model to use the main tools on this device and show what passed or failed. Open Feature tests here or from Self-check. The overnight review also checks study, memory, files, web search and reading a web page. Keep the app open during a run, and plug in the device for a long overnight run.', screen: 'QualityChecklist' },
  { id: 'skills', icon: 'zap', title: 'Skills', body: 'A skill is a short set of instructions in the open SKILL.md format. Import one file, a zip, or a skill pack with many skills at once in Settings, Skills. Start a message with /skill-name, or let the AI pick a skill that fits. Scripts inside a skill are never run.' },
  { id: 'mcp', icon: 'plug', title: 'MCP tool servers', body: 'MCP lets Atlantis use tools, resources and ready-made prompts from other apps and servers. Open Settings, MCP tool servers, add a server web address or paste a Claude/OpenClaw style JSON config. Press Sign in for servers that use browser sign-in, or paste an access token. A list of well-known servers such as Notion, Linear, GitHub, DeepWiki and Microsoft Learn lets you turn one on with a switch. The server lists its tools, and you can choose which tools each server offers. Every call asks for your yes first. Inputs go to that server, so only connect servers you trust. Local command servers work in the Windows app.', screen: 'McpServers' },
  { id: 'backup', icon: 'save', title: 'Backup and sync', body: 'Backup and sync exports and restores all your data. Nearby sync keeps two devices in step; when both changed the same chat, a copy marked "sync conflict" is kept so nothing is lost, and the Sync conflicts screen lets you keep one or both.' },
  { id: 'privacy', icon: 'shield', title: 'What stays on this device', body: 'Chats, memories, skills, saved settings and MCP tokens stay in this app on this device. Incognito chats are never written to storage. Messages leave the device only when you use a remote model or server, open a website for the tool, or turn on sync. The tool audit log lists every tool call. You can copy or share logs and diagnostics from About.' },
  { id: 'help', icon: 'life-buoy', title: 'When something is wrong', body: 'Open Settings, Self-check to test models, storage, backup and the network. In About you can check for updates, copy diagnostics and share the logs. If a model is slow, try a smaller model or fewer tools for that chat.', screen: 'SelfCheck' },
];

/** In-app help: short guides and a plain statement of what stays on the device. Reached from Settings. */
export const HelpScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']} testID="help-screen">
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.backButton} hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Help</Text>
        <TouchableOpacity accessibilityLabel="Open About" onPress={() => navigation.navigate('About')} style={styles.backButton} testID="help-about">
          <Icon name="info" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={[styles.content, wide.column, wide.isWide && styles.wideGrid]}>
        {SECTIONS.map((base) => ({
          ...base,
          body: base.id === 'agent' ? agentHelpBody() : base.id === 'browser' ? browserHelpBody() : base.id === 'coding' ? codingHelpBody() : base.body,
        })).map((section) => (
          <View key={section.id} style={[styles.card, wide.isWide && styles.cardHalf]} testID={`help-${section.id}`}>
            <View style={styles.titleRow}>
              <Icon name={section.icon} size={17} color={colors.primary} />
              <Text style={[styles.title, { color: colors.text }]}>{section.title}</Text>
            </View>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{section.body}</Text>
            {section.screen && (
              <TouchableOpacity style={styles.linkRow} onPress={() => navigation.navigate(section.screen)} testID={`help-open-${section.id}`} accessibilityRole="button" accessibilityLabel={`Open ${section.title}`}>
                <Text style={[styles.linkText, { color: colors.primary }]}>Open {section.title}</Text>
                <Icon name="chevron-right" size={16} color={colors.primary} />
              </TouchableOpacity>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, minHeight: 60,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface, ...shadows.small, zIndex: 1,
  },
  backButton: { width: 36, padding: SPACING.xs },
  headerTitle: { ...TYPOGRAPHY.h2, color: colors.text },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  wideGrid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'flex-start' as const },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm, backgroundColor: colors.surface, width: '100%' as const },
  cardHalf: { width: '48%' as const },
  titleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.bodySmall },
  linkRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, paddingTop: SPACING.xs },
  linkText: { ...TYPOGRAPHY.bodySmall },
});

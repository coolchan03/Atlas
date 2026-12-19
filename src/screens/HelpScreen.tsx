import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useWideLayout } from '../hooks/useWideLayout';

const SECTIONS: Array<{ id: string; icon: string; title: string; body: string; screen?: string }> = [
  { id: 'start', icon: 'play-circle', title: 'Start here', body: 'Pick a text model in Models. Download one to run everything on this device with no internet, or add a remote server to use a model on your computer. Then open Chats and type a message.' },
  { id: 'chats', icon: 'message-circle', title: 'Chats and incognito', body: 'An incognito chat (eye-off icon) is never saved: it is gone when you close it, and it shows a coloured band in the chat. Empty chats are removed automatically when you leave them, start a new chat or open the app. PIN lock and protected projects keep chats sealed.' },
  { id: 'agent', icon: 'cpu', title: 'Agent mode', body: 'Turn on Agent mode in Chat settings. The assistant can then work this computer like a person: look at the screen, click, type, press keys, run commands (Windows app), use websites, files and code, step by step. Every risky step asks you first. The band under the chat header shows when Agent mode is on, and Tools has a kill switch that stops every tool at once.' },
  { id: 'skills', icon: 'zap', title: 'Skills', body: 'A skill is a short set of instructions in the open SKILL.md format. Import one file, a zip, or a skill pack with many skills at once in Settings, Skills. Start a message with /skill-name, or let the AI pick a skill that fits. Scripts inside a skill are never run.' },
  { id: 'mcp', icon: 'plug', title: 'MCP tool servers', body: 'MCP lets Atlantis use tools from other apps and servers. Open Settings, MCP tool servers, add a server web address or paste a Claude/OpenClaw style JSON config. The server lists its tools, and every call asks for your yes first. Inputs go to that server, so only connect servers you trust. Servers that run a local command are not supported yet.', screen: 'McpServers' },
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
        {SECTIONS.map((section) => (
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

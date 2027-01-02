import React, { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { ScreenHeader } from '../components/ScreenHeader';
import { MarkdownText } from '../components/MarkdownText';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { useChatStore } from '../stores/chatStore';
import { useTeamStore } from '../teams/store';
import { isTeamRunRunning, runTeamInProject } from '../teams/runner';
import { TeamRunningBar, teamWorkingText } from './TeamRunningBar';
import { teamChatTask } from '../teams/teamChat';
import { pickTextFiles, type PickedText } from '../documents/pickTextFile';
import { materialBlock } from '../roundtable/materials';
import { SendOnButton } from '../share/SendOnButton';
import type { Team } from '../teams/types';
import { useKeptText } from '../drafts/keptText';
import { CopyButton } from '../components/CopyButton';

/** A chat with a team. Each message goes to every member; what they say and make is kept in this chat. */
export const TeamChatScreen: React.FC<{ conversationId: string; team: Team; starter?: string }> = ({ conversationId, team, starter }) => {
  const navigation = useNavigation<any>();
  const wide = useWideLayout();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const messages = useChatStore((s) => s.conversations.find((c) => c.id === conversationId)?.messages);
  const projectId = useChatStore((s) => s.conversations.find((c) => c.id === conversationId)?.projectId);
  const run = useTeamStore((s) => s.runs[team.id]);
  const [text, setText] = useKeptText(`team-chat-${conversationId}`, starter);
  const [files, setFiles] = useState<PickedText[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scroll = useRef<ScrollView>(null);
  const shown = (messages ?? []).filter((m) => m.role === 'user' || m.role === 'assistant');

  const send = async (): Promise<void> => {
    const question = text.trim();
    if (!question || busy) return;
    if (isTeamRunRunning(team.id)) { setError('This team is working on something else. Wait for it to finish, or stop it.'); return; }
    const asked = [question, ...files.map((f) => materialBlock(f.name, f.text))].join('\n\n');
    const task = teamChatTask(shown, asked);
    useChatStore.getState().addMessage(conversationId, { role: 'user', content: asked });
    setText('');
    setFiles([]);
    setError('');
    setBusy(true);
    try {
      const record = await runTeamInProject(team.id, task, { conversationId, projectId });
      if (record.status === 'error') setError(`The team stopped: ${record.error ?? 'unknown error'}`);
    } catch (e) {
      setError(`The team stopped: ${(e as Error)?.message || String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const attach = async (): Promise<void> => {
    setError('');
    try {
      const picked = await pickTextFiles();
      setFiles((have) => [...have, ...picked]);
    } catch (e) {
      setError(`That file could not be read: ${(e as Error)?.message || String(e)}`);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']} testID="team-chat-screen">
      <ScreenHeader title={team.name} />
      <TeamRunningBar team={team} run={run} />
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView ref={scroll} style={styles.fill} contentContainerStyle={[styles.content, wide.column]} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} keyboardShouldPersistTaps="handled">
          <Text style={styles.help}>{`${team.members.map((m) => m.name).join(', ')}. Ask for anything: they can search the web and make documents and slides.`}</Text>
          <TouchableOpacity onPress={() => navigation.navigate('TeamDetail', { teamId: team.id })} accessibilityRole="button" accessibilityLabel="Members and settings" testID="team-chat-settings">
            <Text style={styles.link}>Members and settings</Text>
          </TouchableOpacity>
          {shown.map((m) => (
            <View key={m.id} style={m.role === 'user' ? styles.mine : styles.theirs}>
              {m.role === 'user' ? <Text style={styles.body} selectable>{m.content}</Text> : <><MarkdownText>{m.content}</MarkdownText><View style={styles.row}><CopyButton text={m.content} testID={`copy-${m.id}`} /><SendOnButton text={m.content} testID={`send-on-${m.id}`} /></View></>}
            </View>
          ))}
          {busy && (
            <View style={styles.row} testID="team-chat-working">
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.help}>{teamWorkingText(team, run).title}</Text>
            </View>
          )}
          {!!error && <Text style={styles.error} testID="team-chat-error">{error}</Text>}
        </ScrollView>
        {files.length > 0 && (
          <View style={styles.files}>
            {files.map((f, i) => (
              <TouchableOpacity key={`${f.name}-${i}`} onPress={() => setFiles(files.filter((_, at) => at !== i))} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`} testID={`team-chat-file-${i}`}>
                <Text style={styles.help}>{`${f.name} (tap to remove)`}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.inputRow}>
          <TouchableOpacity onPress={() => { void attach(); }} disabled={busy} style={styles.send} accessibilityRole="button" accessibilityLabel="Attach files for the team" accessibilityState={{ disabled: busy }} testID="team-chat-attach">
            <Icon name="paperclip" size={18} color={colors.primary} />
          </TouchableOpacity>
          <TextInput value={text} onChangeText={setText} multiline style={styles.input} placeholder="Ask the team" placeholderTextColor={colors.textMuted} accessibilityLabel="Message to the team" testID="team-chat-input" />
          <TouchableOpacity onPress={() => { void send(); }} disabled={busy || !text.trim()} style={styles.send} accessibilityRole="button" accessibilityLabel="Send to the team" accessibilityState={{ disabled: busy || !text.trim(), busy }} testID="team-chat-send">
            <Icon name="send" size={18} color={busy || !text.trim() ? colors.textMuted : colors.primary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  container: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md },
  help: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, flexShrink: 1 },
  link: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
  mine: { alignSelf: 'flex-end' as const, maxWidth: '85%' as const, borderWidth: 1, borderColor: colors.primary, borderRadius: SPACING.sm, padding: SPACING.md },
  theirs: { borderWidth: 1, borderColor: colors.border, borderRadius: SPACING.sm, padding: SPACING.md },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  files: { paddingHorizontal: SPACING.md, gap: SPACING.xs },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  inputRow: { flexDirection: 'row' as const, alignItems: 'flex-end' as const, gap: SPACING.sm, padding: SPACING.md, borderTopWidth: 1, borderTopColor: colors.border },
  input: { ...TYPOGRAPHY.body, color: colors.text, flex: 1, maxHeight: SPACING.xxl * 4, borderWidth: 1, borderColor: colors.border, borderRadius: SPACING.sm, padding: SPACING.md },
  send: { padding: SPACING.md },
});

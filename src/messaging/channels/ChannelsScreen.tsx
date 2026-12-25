/**
 * Chat channels: connect Discord, Slack, WhatsApp (Cloud API) or Signal (a signal-cli REST bridge) so Atlantis
 * answers messages from there. Answers are plain text with no tools. Only the chats the person adds are answered.
 * Tokens stay in the device's secure store. WhatsApp inbound messages need a webhook receiver, which is not built in yet.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Button } from '../../components/Button';
import { useChannels } from './store';
import { saveChannelSecret } from './secrets';
import { validateChannelSetup } from './runtime';
import type { ChannelId } from './types';

interface ChannelInfo {
  title: string;
  note: string;
  secretLabel: string;
  targetLabel: string;
  targetHint: string;
  accountLabel?: string;
}

const INFO: Record<ChannelId, ChannelInfo> = {
  discord: {
    title: 'Discord', note: 'Make a bot in the Discord Developer Portal, give it the Message Content intent and permission to read and send messages in one channel.',
    secretLabel: 'Bot token', targetLabel: 'Channel ID', targetHint: 'Right-click the channel, Copy Channel ID (turn on Developer Mode)',
  },
  slack: {
    title: 'Slack', note: 'Make a Slack app with a bot token (xoxb) that can read history and post messages in one channel.',
    secretLabel: 'Bot token', targetLabel: 'Channel ID', targetHint: 'Starts with C, for example C01234567',
  },
  whatsapp: {
    title: 'WhatsApp', note: 'WhatsApp Cloud API from Meta. Sending answers works; receiving messages needs a webhook receiver, which is not built in yet.',
    secretLabel: 'Access token', targetLabel: 'Phone number ID', targetHint: 'From the WhatsApp Cloud API settings',
  },
  signal: {
    title: 'Signal', note: 'Needs a signal-cli REST bridge that you run (for example on your computer). Atlantis asks the bridge for new direct messages.',
    secretLabel: '', targetLabel: 'Bridge URL', targetHint: 'http://127.0.0.1:8080', accountLabel: 'Signal number in international form',
  },
};

const splitList = (text: string): string[] => text.split(',').map((part) => part.trim()).filter(Boolean);

/** One channel card: token or bridge, destination, allowed chats, on switch and status. */
const ChannelCard: React.FC<{ channel: ChannelId }> = ({ channel }) => {
  const { colors } = useTheme();
  const info = INFO[channel];
  const saved = useChannels.getState().entries[channel];
  const [secret, setSecret] = useState('');
  const [target, setTarget] = useState(saved.target);
  const [account, setAccount] = useState(saved.account);
  const [allowed, setAllowed] = useState(saved.allowed.join(', '));
  const [note, setNote] = useState('');
  const entry = useChannels((s) => s.entries[channel]);
  const enabled = entry.enabled;

  const save = async () => {
    const allowedList = splitList(allowed);
    const problem = validateChannelSetup(channel, { ...entry, target: target.trim(), account: account.trim(), allowed: allowedList }, channel === 'signal' ? null : secret.trim());
    if (problem) { setNote(problem); return; }
    try {
      if (channel !== 'signal') await saveChannelSecret(channel, secret.trim());
      useChannels.getState().patch(channel, { target, account, allowed: allowedList });
      useChannels.getState().bumpSecretVersion();
      setSecret('');
      setNote('Saved.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not save. Try again.');
    }
  };

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border }];
  return (
    <View style={[styles.card, { borderColor: colors.border }]}>
      <View style={styles.row}>
        <Text style={styles.title}>{info.title}</Text>
        <Switch value={enabled} onValueChange={(v) => useChannels.getState().patch(channel, { enabled: v })}
          accessibilityLabel={`${info.title} on`} testID={`channel-${channel}-enabled`} />
      </View>
      <Text style={styles.note}>{info.note}</Text>
      {channel !== 'signal' ? (
        <TextInput value={secret} onChangeText={setSecret} secureTextEntry autoCapitalize="none" autoCorrect={false}
          placeholder={info.secretLabel} placeholderTextColor={colors.textMuted} style={inputStyle} testID={`channel-${channel}-secret`} />
      ) : null}
      <TextInput value={target} onChangeText={setTarget} autoCapitalize="none" autoCorrect={false}
        placeholder={info.targetLabel} placeholderTextColor={colors.textMuted} style={inputStyle} testID={`channel-${channel}-target`} />
      <Text style={styles.note}>{info.targetHint}</Text>
      {info.accountLabel ? (
        <TextInput value={account} onChangeText={setAccount} autoCapitalize="none" autoCorrect={false}
          placeholder={info.accountLabel} placeholderTextColor={colors.textMuted} style={inputStyle} testID={`channel-${channel}-account`} />
      ) : null}
      <TextInput value={allowed} onChangeText={setAllowed} autoCapitalize="none" autoCorrect={false}
        placeholder="Extra allowed chat IDs or phone numbers, comma separated" placeholderTextColor={colors.textMuted}
        style={inputStyle} testID={`channel-${channel}-allowed`} />
      <Button title="Save" onPress={() => { void save(); }} testID={`channel-${channel}-save`} />
      {entry.status ? <Text style={styles.note} testID={`channel-${channel}-status`}>{entry.status}</Text> : null}
      {note ? <Text style={styles.note} testID={`channel-${channel}-note`}>{note}</Text> : null}
    </View>
  );
};

/** Settings screen for the four chat channels. */
export const ChannelsScreen: React.FC = () => {
  const { colors } = useTheme();
  const answer = useChannels((s) => s.answer);
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="channels-screen">
      <ScreenHeader title="Chat channels" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.note}>Answer messages from Discord, Slack, WhatsApp or Signal while Atlantis is open. Messages from a channel get a plain-text answer only: no files, commands, web search or browser tools run from a channel. Only the chats you allow here are answered; strangers get no reply. Tokens stay in the device&apos;s secure store.</Text>
        <View style={styles.row}>
          <Text style={styles.title}>Answer messages from channels</Text>
          <Switch value={answer} onValueChange={(v) => useChannels.getState().setAnswer(v)} accessibilityLabel="Answer messages from channels" testID="channels-answer" />
        </View>
        {(['discord', 'slack', 'whatsapp', 'signal'] as ChannelId[]).map((channel) => <ChannelCard key={channel} channel={channel} />)}
        <Text style={styles.note}>Messages pass through the channel&apos;s servers, so they are not private the way an on-device chat is. Approvals are answered in Atlantis, not in the channel.</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.body, flexShrink: 1 },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: 44 },
});

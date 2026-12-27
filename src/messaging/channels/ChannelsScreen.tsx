/**
 * Chat channels: connect Discord, Slack, WhatsApp (Cloud API) or Signal (a signal-cli REST bridge) so Atlantis
 * answers messages from there. Answers are plain text with no tools. Only the chats the person adds are answered.
 * Tokens stay in the device's secure store. WhatsApp inbound messages need a webhook receiver, which is not built in yet.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Button } from '../../components/Button';
import { useChannels, type ChannelEntry } from './store';
import { clearChannelSecret, hasChannelSecret, loadChannelSecret, saveChannelSecret } from './secrets';
import { validateChannelSetup } from './runtime';
import type { ChannelId } from './types';

interface ChannelInfo {
  title: string;
  note: string;
  secretLabel: string;
  targetLabel: string;
  targetHint: string;
  accountLabel?: string;
  /** Official page where the person gets the token or sets up the bridge. */
  keyUrl: string;
  keyLabel: string;
}

const INFO: Record<ChannelId, ChannelInfo> = {
  discord: {
    title: 'Discord', note: 'Make a bot in the Discord Developer Portal, give it the Message Content intent and permission to read and send messages in one channel.',
    secretLabel: 'Bot token', targetLabel: 'Channel ID', targetHint: 'Right-click the channel, Copy Channel ID (turn on Developer Mode)',
    keyUrl: 'https://discord.com/developers/applications', keyLabel: 'Open the Discord Developer Portal',
  },
  slack: {
    title: 'Slack', note: 'Make a Slack app with a bot token (xoxb) that can read history and post messages in one channel.',
    secretLabel: 'Bot token', targetLabel: 'Channel ID', targetHint: 'Starts with C, for example C01234567',
    keyUrl: 'https://api.slack.com/apps?new_app=1', keyLabel: 'Create a Slack app and get a bot token',
  },
  whatsapp: {
    title: 'WhatsApp', note: 'WhatsApp Cloud API from Meta. Sending answers works; receiving messages needs a webhook receiver, which is not built in yet.',
    secretLabel: 'Access token', targetLabel: 'Phone number ID', targetHint: 'From the WhatsApp Cloud API settings',
    keyUrl: 'https://developers.facebook.com/apps/', keyLabel: 'Open Meta for Developers for WhatsApp',
  },
  signal: {
    title: 'Signal', note: 'Needs a signal-cli REST bridge that you run (for example on your computer). Atlantis asks the bridge for new direct messages.',
    secretLabel: '', targetLabel: 'Bridge URL', targetHint: 'http://127.0.0.1:8080', accountLabel: 'Signal number in international form',
    keyUrl: 'https://github.com/bbernhard/signal-cli-rest-api', keyLabel: 'How to run a Signal REST bridge',
  },
};

interface Note { text: string; error: boolean }
interface Draft { target: string; account: string; allowed: string; secret: string }

const splitList = (text: string): string[] => text.split(',').map((part) => part.trim()).filter(Boolean);
const errorText = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

/** The saved entry with the values currently typed in the form, cleaned the same way the store cleans them. */
function cleanEntry(entry: ChannelEntry, draft: Draft): ChannelEntry {
  return { ...entry, target: draft.target.trim(), account: draft.account.trim(), allowed: splitList(draft.allowed) };
}

/** Sends a status or error line. Errors use the error color; information uses the secondary text color. */
const NoteLine: React.FC<{ note: Note | null; testID?: string }> = ({ note, testID }) => {
  const { colors } = useTheme();
  if (!note) return null;
  return <Text style={[styles.note, { color: note.error ? colors.error : colors.textSecondary }]} testID={testID}>{note.text}</Text>;
};

/** One channel card: token or bridge, destination, allowed chats, on switch and status. */
const ChannelCard: React.FC<{ channel: ChannelId }> = ({ channel }) => {
  const { colors } = useTheme();
  const info = INFO[channel];
  const saved = useChannels.getState().entries[channel];
  const [secret, setSecret] = useState('');
  const [target, setTarget] = useState(saved.target);
  const [account, setAccount] = useState(saved.account);
  const [allowed, setAllowed] = useState(saved.allowed.join(', '));
  const [note, setNote] = useState<Note | null>(null);
  const [secretSaved, setSecretSaved] = useState<boolean | null>(channel === 'signal' ? false : null);
  const [busy, setBusy] = useState(false);
  const entry = useChannels((s) => s.entries[channel]);
  const enabled = entry.enabled;
  const needsSecret = channel !== 'signal';

  useEffect(() => {
    if (!needsSecret) return undefined;
    let live = true;
    hasChannelSecret(channel)
      .then((present) => { if (live) setSecretSaved(present); })
      .catch(() => { if (live) setSecretSaved(false); });
    return () => { live = false; };
  }, [channel, needsSecret]);

  /** Validates the typed values against the secure store. A new token wins; otherwise a saved token is accepted. */
  const validate = async (): Promise<{ problem: string | null; nextSecret: string; fields: ChannelEntry }> => {
    const draft = { target, account, allowed, secret };
    const fields = cleanEntry(entry, draft);
    const nextSecret = secret.trim();
    const existingSecret = needsSecret ? await loadChannelSecret(channel) : null;
    const usableSecret = needsSecret ? (nextSecret || existingSecret) : null;
    return { problem: validateChannelSetup(channel, fields, usableSecret), nextSecret, fields };
  };

  /** Writes a new token only when one was typed. A blank box keeps the saved token. */
  const keepNewSecret = async (nextSecret: string): Promise<void> => {
    if (!needsSecret || !nextSecret) return;
    await saveChannelSecret(channel, nextSecret);
    setSecretSaved(true);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { problem, nextSecret, fields } = await validate();
      if (problem) { setNote({ text: problem, error: true }); return; }
      await keepNewSecret(nextSecret);
      useChannels.getState().patch(channel, { target: fields.target, account: fields.account, allowed: fields.allowed });
      useChannels.getState().bumpSecretVersion();
      setSecret('');
      setNote({ text: nextSecret ? 'Saved. The new token is stored securely.' : 'Saved.', error: false });
    } catch (error) {
      setNote({ text: errorText(error, 'Could not save. Try again.'), error: true });
    } finally {
      setBusy(false);
    }
  };

  /** Turning a channel on requires valid settings and a usable token. A broken channel is never enabled silently. */
  const toggle = async (on: boolean) => {
    if (!on) { useChannels.getState().patch(channel, { enabled: false }); return; }
    if (busy) return;
    setBusy(true);
    try {
      const { problem, nextSecret, fields } = await validate();
      if (problem) {
        useChannels.getState().patch(channel, { enabled: false });
        setNote({ text: problem, error: true });
        return;
      }
      await keepNewSecret(nextSecret);
      useChannels.getState().patch(channel, { enabled: true, target: fields.target, account: fields.account, allowed: fields.allowed });
      useChannels.getState().bumpSecretVersion();
      setSecret('');
      setNote({ text: 'Saved. This channel is on.', error: false });
    } catch (error) {
      useChannels.getState().patch(channel, { enabled: false });
      setNote({ text: errorText(error, 'Could not turn this channel on. Try again.'), error: true });
    } finally {
      setBusy(false);
    }
  };

  /** Removes the stored token only after a separate confirmation, and turns the channel off. */
  const confirmRemoveSecret = () => {
    Alert.alert('Remove saved token?', `Without a ${info.secretLabel.toLowerCase()}, ${info.title} stops answering messages until you add a new token.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void removeSecret(); } },
    ]);
  };

  const removeSecret = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await clearChannelSecret(channel);
      useChannels.getState().patch(channel, { enabled: false });
      useChannels.getState().bumpSecretVersion();
      setSecret('');
      setSecretSaved(false);
      setNote({ text: 'Saved token removed. This channel is off until you add a token.', error: false });
    } catch (error) {
      setNote({ text: errorText(error, 'Could not remove the token. Try again.'), error: true });
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }];
  const placeholderColor = colors.textSecondary;
  const secretPlaceholder = secretSaved ? 'Saved token. Leave blank to keep it' : info.secretLabel;
  const tokenStatus = secretSaved === null ? 'Checking saved token...' : secretSaved ? 'A token is saved securely. Leave the box blank to keep it.' : 'No saved token yet.';
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`channel-card-${channel}`}>
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.text }]} testID={`channel-${channel}-title`}>{info.title}</Text>
        <Switch value={enabled} disabled={busy} onValueChange={(v) => { void toggle(v); }}
          accessibilityLabel={`${info.title} on`} testID={`channel-${channel}-enabled`}
          trackColor={{ false: colors.border, true: `${colors.primary}80` }}
          thumbColor={enabled ? colors.primary : colors.textMuted} />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]} testID={`channel-${channel}-description`}>{info.note}</Text>
      <TouchableOpacity
        style={styles.link}
        onPress={() => { Linking.openURL(info.keyUrl).catch(() => setNote({ text: 'Could not open the page. Copy the address and open it in your browser.', error: true })); }}
        accessibilityRole="link"
        testID={`channel-${channel}-key-link`}
      >
        <Icon name="external-link" size={16} color={colors.primary} />
        <Text style={[styles.linkText, { color: colors.primary }]}>{info.keyLabel}</Text>
      </TouchableOpacity>
      {needsSecret ? (
        <>
          <TextInput value={secret} onChangeText={setSecret} secureTextEntry autoCapitalize="none" autoCorrect={false}
            placeholder={secretPlaceholder} placeholderTextColor={placeholderColor} style={inputStyle} testID={`channel-${channel}-secret`} />
          <Text style={[styles.note, { color: colors.textSecondary }]} testID={`channel-${channel}-secret-status`}>{tokenStatus}</Text>
        </>
      ) : null}
      <TextInput value={target} onChangeText={setTarget} autoCapitalize="none" autoCorrect={false}
        placeholder={info.targetLabel} placeholderTextColor={placeholderColor} style={inputStyle} testID={`channel-${channel}-target`} />
      <Text style={[styles.note, { color: colors.textSecondary }]} testID={`channel-${channel}-target-hint`}>{info.targetHint}</Text>
      {info.accountLabel ? (
        <TextInput value={account} onChangeText={setAccount} autoCapitalize="none" autoCorrect={false}
          placeholder={info.accountLabel} placeholderTextColor={placeholderColor} style={inputStyle} testID={`channel-${channel}-account`} />
      ) : null}
      <TextInput value={allowed} onChangeText={setAllowed} autoCapitalize="none" autoCorrect={false}
        placeholder="Extra allowed chat IDs or phone numbers, comma separated" placeholderTextColor={placeholderColor}
        style={inputStyle} testID={`channel-${channel}-allowed`} />
      <Button title={busy ? 'Saving' : 'Save'} loading={busy} onPress={() => { void save(); }} testID={`channel-${channel}-save`} />
      {needsSecret && secretSaved ? (
        <Button title="Remove saved token" variant="ghost" size="small" disabled={busy}
          onPress={confirmRemoveSecret} testID={`channel-${channel}-remove-secret`} />
      ) : null}
      {entry.status ? <Text style={[styles.note, { color: colors.textSecondary }]} testID={`channel-${channel}-status`}>{entry.status}</Text> : null}
      <NoteLine note={note} testID={`channel-${channel}-note`} />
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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.note, { color: colors.textSecondary }]} testID="channels-intro">Answer messages from Discord, Slack, WhatsApp or Signal while Atlantis is open. Messages from a channel get a plain-text answer only: no files, commands, web search or browser tools run from a channel. Only the chats you allow here are answered; strangers get no reply. Tokens stay in the device&apos;s secure store.</Text>
        <View style={styles.row}>
          <Text style={[styles.title, { color: colors.text }]}>Answer messages from channels</Text>
          <Switch value={answer} onValueChange={(v) => useChannels.getState().setAnswer(v)} accessibilityLabel="Answer messages from channels" testID="channels-answer"
            trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={answer ? colors.primary : colors.textMuted} />
        </View>
        {(['discord', 'slack', 'whatsapp', 'signal'] as ChannelId[]).map((channel) => <ChannelCard key={channel} channel={channel} />)}
        <Text style={[styles.note, { color: colors.textSecondary }]} testID="channels-privacy-note">Messages pass through the channel&apos;s servers, so they are not private the way an on-device chat is. Approvals are answered in Atlantis, not in the channel.</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  title: { ...TYPOGRAPHY.body, flexShrink: 1 },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.md, minHeight: SIZES.touchTarget },
  link: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touchTarget, alignSelf: 'flex-start' },
  linkText: { ...TYPOGRAPHY.bodySmall },
});

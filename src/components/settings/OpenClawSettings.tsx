import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { OpenClawSetupSteps } from './OpenClawSetupSteps';
import { useTheme, useThemedStyles } from '../../theme';
import { askSavedOpenClaw, loadOpenClawConnection, saveOpenClawConnection } from '../../services/openclaw/openclawSettings';
import { createStyles } from './OpenClawSettings.styles';
import { logIgnored } from '../../utils/logIgnored';

const SYSTEM = 'You are the assistant of the person who owns this computer. Answer briefly and plainly.';

/**
 * OpenClaw on your computer, reached over your local network. The address and token are saved here; the token goes
 * to the keychain and is never shown again. Test connection checks the gateway; the task box sends one request.
 */
export const OpenClawSettings: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [address, setAddress] = useState('');
  const [agent, setAgent] = useState('');
  const [token, setToken] = useState('');
  const [tokenSaved, setTokenSaved] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [task, setTask] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadOpenClawConnection().then((c) => {
      if (!live || !c) return;
      setAddress(c.baseUrl);
      setAgent(c.agent ?? '');
      setTokenSaved(!!c.token);
    }).catch(logIgnored('OpenClawSettings: loading the saved connection'));
    return () => { live = false; };
  }, []);

  const save = async () => {
    await saveOpenClawConnection({ baseUrl: address, agent, token: token || (tokenSaved ? await savedToken() : '') });
    setTokenSaved(!!token.trim() || tokenSaved);
    setToken('');
    setStatus('Saved.');
  };

  const test = async () => {
    setBusy(true);
    const result = await askSavedOpenClaw([{ role: 'user', content: 'Reply with the single word ok.' }]);
    setBusy(false);
    setStatus(result.ok ? 'Connected to OpenClaw.' : result.message);
  };

  const send = async () => {
    const text = task.trim();
    if (!text) return;
    setBusy(true);
    const result = await askSavedOpenClaw([{ role: 'system', content: SYSTEM }, { role: 'user', content: text }]);
    setBusy(false);
    setReply(result.ok ? result.text : result.message);
  };

  return (
    <View style={styles.section} testID="openclaw-settings">
      <Text style={styles.title}>OpenClaw on your computer</Text>
      <Text style={styles.hint}>
        OpenClaw runs on Windows. Turn on its chat endpoint and give it a token, then enter the computer's address on
        your network, for example http://192.168.1.20:18789. Your phone and the computer must be on the same network.
      </Text>
      <OpenClawSetupSteps colors={colors} />
      <TextInput value={address} onChangeText={setAddress} placeholder="http://192.168.1.20:18789" placeholderTextColor={colors.textMuted}
        autoCapitalize="none" autoCorrect={false} style={styles.input} accessibilityLabel="OpenClaw address" />
      <TextInput value={agent} onChangeText={setAgent} placeholder="Agent name (blank for the default agent)" placeholderTextColor={colors.textMuted}
        autoCapitalize="none" autoCorrect={false} style={styles.input} accessibilityLabel="OpenClaw agent" />
      <TextInput value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" autoCorrect={false}
        placeholder={tokenSaved ? 'Token saved. Type a new one to replace it.' : 'Gateway token'} placeholderTextColor={colors.textMuted}
        style={styles.input} accessibilityLabel="OpenClaw token" />
      <TouchableOpacity onPress={save} style={styles.button} accessibilityLabel="Save OpenClaw settings">
        <Text style={styles.buttonText}>Save</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={test} style={styles.button} disabled={busy} accessibilityLabel="Test OpenClaw connection">
        <Text style={styles.buttonText}>Test connection</Text>
      </TouchableOpacity>
      {status ? <Text style={styles.status} testID="openclaw-status">{status}</Text> : null}
      <TextInput value={task} onChangeText={setTask} placeholder="Ask OpenClaw to do something" placeholderTextColor={colors.textMuted}
        multiline style={styles.input} accessibilityLabel="OpenClaw task" />
      <TouchableOpacity onPress={send} style={styles.button} disabled={busy} accessibilityLabel="Send task to OpenClaw">
        <Text style={styles.buttonText}>Send task</Text>
      </TouchableOpacity>
      {busy ? <ActivityIndicator color={colors.primary} /> : null}
      {reply ? <Text style={styles.reply} testID="openclaw-reply">{reply}</Text> : null}
    </View>
  );
};

async function savedToken(): Promise<string> {
  const c = await loadOpenClawConnection();
  return c?.token ?? '';
}

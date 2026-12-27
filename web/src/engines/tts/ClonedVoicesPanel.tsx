// Windows only: sets up the voice server, starts it, and adds a cloned voice from a recording.
// All the work is in voicebox.ts; this is only the form. Registered from main.tsx when the desktop shell has a voice bridge.
import React, { useCallback, useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../../src/theme';
import { createStyles } from '../../../../src/components/settings/settingsPanelStyles';
import { logIgnored } from '../../../../src/utils/logIgnored';
import { createClonedVoice, installVoicebox, installedVoicebox, removeVoicebox, startVoicebox, voiceboxStatus, type VoiceboxStatus } from './voicebox';

/** Opens the system file picker for one WAV file and returns its bytes, or null when the person cancels. */
function pickWav(): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.wav,audio/wav';
    input.onchange = async () => {
      const file = input.files?.[0];
      resolve(file ? new Uint8Array(await file.arrayBuffer()) : null);
    };
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

const stateText = (status: VoiceboxStatus | null): string => {
  if (!status) return 'Checking the voice server.';
  if (status.installing) return 'Setting up the voice server. This takes a few minutes the first time.';
  if (status.running) return 'Voice server is running.';
  if (status.installed) return 'Voice server is set up. Start it to add or use voices.';
  return 'The voice server is not set up yet.';
};

export const ClonedVoicesPanel: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [name, setName] = useState('');
  const [said, setSaid] = useState('');
  const [voices, setVoices] = useState<{ id: string; name: string }[]>([]);
  const [status, setStatus] = useState<VoiceboxStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => installedVoicebox().then(setVoices).catch(() => setVoices([])), []);
  const refreshStatus = useCallback(() => voiceboxStatus().then(setStatus).catch(() => setStatus(null)), []);
  useEffect(() => { void refresh(); void refreshStatus(); }, [refresh, refreshStatus]);

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try { await work(); setMessage(label); } catch (e) { setMessage(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const install = () => run('Voice server is set up.', async () => {
    setStatus((s) => (s ? { ...s, installing: true } : s));
    try { setStatus(await installVoicebox()); } finally { await refreshStatus(); }
  });

  const start = () => run('Voice server is running.', async () => {
    await startVoicebox();
    await refreshStatus();
    await refresh();
  });

  const add = () => run('Voice added.', async () => {
    const wav = await pickWav();
    if (!wav) throw new Error('No recording chosen.');
    await createClonedVoice(name.trim(), wav, said.trim());
    setName('');
    setSaid('');
    await refresh();
  });

  const remove = (id: string) => run('Voice removed.', async () => { await removeVoicebox(id); await refresh(); });

  const installed = !!status?.installed || !!status?.running;
  const running = !!status?.running;
  const installing = !!status?.installing;

  return (
    <View style={styles.section} testID="cloned-voices-panel">
      <Text style={styles.title}>Cloned voices</Text>
      <Text style={styles.hint}>The voice server (Voicebox, MIT licence) is downloaded once into the Atlas data folder with its own Python, runs on 127.0.0.1 only, and keeps its data there. Add a voice from a short WAV recording and the words said in it. Some voice engines have non-commercial weights, so check the licence of the one you use.</Text>
      <Text style={styles.status} testID="voicebox-state">{stateText(status)}</Text>
      {!installed && (
        <TouchableOpacity style={styles.button} onPress={install} disabled={busy || installing} testID="voicebox-install"><Text style={styles.buttonText}>{installing ? 'Setting up' : 'Set up voice server'}</Text></TouchableOpacity>
      )}
      {installed && !running && (
        <TouchableOpacity style={styles.button} onPress={start} disabled={busy} testID="voicebox-start"><Text style={styles.buttonText}>Start voice server</Text></TouchableOpacity>
      )}
      {installed && (
        <>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Name for the voice" placeholderTextColor={colors.textMuted} testID="voicebox-name" />
          <TextInput style={styles.input} value={said} onChangeText={setSaid} placeholder="The words said in the recording" placeholderTextColor={colors.textMuted} multiline testID="voicebox-said" />
          <TouchableOpacity style={styles.button} onPress={add} disabled={busy || !running || !name.trim() || !said.trim()} testID="voicebox-add"><Text style={styles.buttonText}>{running ? 'Start the server first' : 'Choose recording and add voice'}</Text></TouchableOpacity>
        </>
      )}
      {voices.map((v) => (
        <TouchableOpacity key={v.id} onPress={() => remove(v.id)} testID={`voicebox-remove-${v.id}`}><Text style={styles.status}>{v.name}  (tap to remove)</Text></TouchableOpacity>
      ))}
      {message && <Text style={styles.status} testID="voicebox-status">{message}</Text>}
    </View>
  );
};

/** Wired in only by the Windows app; logs a failed registration instead of breaking startup. */
export const registerClonedVoicesPanel = (register: (c: React.ComponentType) => void): void => {
  try { register(ClonedVoicesPanel); } catch (e) { logIgnored('registering the cloned voices panel')(e); }
};

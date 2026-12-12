// Windows only: where a person points Atlas at their voice server program, starts it, and adds a cloned voice from a recording.
// All the work is in voicebox.ts; this is only the form. Registered from main.tsx when the desktop shell has a voice bridge.
import React, { useCallback, useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../../src/theme';
import { createStyles } from '../../../../src/components/settings/OpenClawSettings.styles';
import { logIgnored } from '../../../../src/utils/logIgnored';
import { createClonedVoice, installedVoicebox, removeVoicebox, startVoicebox } from './voicebox';

const PATH_KEY = 'atlas.voicebox.program';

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

export const ClonedVoicesPanel: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [program, setProgram] = useState(() => globalThis.localStorage?.getItem(PATH_KEY) ?? '');
  const [name, setName] = useState('');
  const [said, setSaid] = useState('');
  const [voices, setVoices] = useState<{ id: string; name: string }[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => installedVoicebox().then(setVoices).catch(() => setVoices([])), []);
  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(true);
    setStatus(null);
    try { await work(); setStatus(label); } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const start = () => run('Voice server is running.', async () => {
    globalThis.localStorage?.setItem(PATH_KEY, program.trim());
    await startVoicebox({ command: program.trim() });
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

  return (
    <View style={styles.section} testID="cloned-voices-panel">
      <Text style={styles.title}>Cloned voices</Text>
      <Text style={styles.hint}>Point Atlas at the voice server program on this computer, start it, then add a voice from a short WAV recording and the words said in it. Some voice engines have non-commercial weights, so check the licence of the one you install.</Text>
      <TextInput style={styles.input} value={program} onChangeText={setProgram} placeholder="Path to the voice server program" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} testID="voicebox-program" />
      <TouchableOpacity style={styles.button} onPress={start} disabled={busy || !program.trim()} testID="voicebox-start"><Text style={styles.buttonText}>Start voice server</Text></TouchableOpacity>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Name for the voice" placeholderTextColor={colors.textMuted} testID="voicebox-name" />
      <TextInput style={styles.input} value={said} onChangeText={setSaid} placeholder="The words said in the recording" placeholderTextColor={colors.textMuted} multiline testID="voicebox-said" />
      <TouchableOpacity style={styles.button} onPress={add} disabled={busy || !name.trim() || !said.trim()} testID="voicebox-add"><Text style={styles.buttonText}>Choose recording and add voice</Text></TouchableOpacity>
      {voices.map((v) => (
        <TouchableOpacity key={v.id} onPress={() => remove(v.id)} testID={`voicebox-remove-${v.id}`}><Text style={styles.status}>{v.name}  (tap to remove)</Text></TouchableOpacity>
      ))}
      {status && <Text style={styles.status} testID="voicebox-status">{status}</Text>}
    </View>
  );
};

/** Wired in only by the Windows app; logs a failed registration instead of breaking startup. */
export const registerClonedVoicesPanel = (register: (c: React.ComponentType) => void): void => {
  try { register(ClonedVoicesPanel); } catch (e) { logIgnored('registering the cloned voices panel')(e); }
};

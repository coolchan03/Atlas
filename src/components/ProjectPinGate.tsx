import { KeyboardSafeView } from './KeyboardSafeView';
import React, { useState } from 'react';
import { StyleSheet, Modal, Text, TextInput, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme';
import { useNavigation } from '@react-navigation/native';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked, unlockProject } from '../stores/protectedProjectStorage';
import { formatWait, pinWaitRemaining, recordPinFailure, recordPinSuccess } from '../services/pinThrottle';
import { ErrorState } from './ErrorState';
import { FONT_SIZE, SPACING } from '../constants';

const uiStyles = StyleSheet.create({
  gate: { flex: 1, justifyContent: 'center', padding: 28, gap: 14 },
  title: { fontSize: FONT_SIZE.displayLg, fontWeight: '400' },
  input: { borderWidth: 1, borderRadius: 9, padding: SPACING.md, minHeight: 44 },
  backButton: { padding: 10, minHeight: 44, justifyContent: 'center' },
  backText: { textAlign: 'center' },
  unlockButton: { padding: 14, minHeight: 44, justifyContent: 'center', borderRadius: 9 },
  unlockButtonText: { textAlign: 'center', fontWeight: '400' },
});


/** Metadata-only project vault gate. Projects with documents/chats cannot yet
 * be protected; the protect action checks this before encryption. */
export function ProjectPinGate({ projectId }: { projectId: string }) {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const project = useProjectStore(s => s.projects.find(p => p.id === projectId));
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  void revision;
  const locked = !!project?.pinVerifier && !isProtectedProjectUnlocked(projectId);
  const submit = async () => {
    if (busy || pin.length < 4) return;
    const wait = await pinWaitRemaining('project');
    if (wait > 0) { setError(`Too many wrong PINs. Try again in ${formatWait(wait)}.`); return; }
    setBusy(true);
    try {
      await unlockProject(projectId, pin);
      await recordPinSuccess('project');
      setPin(''); setError(''); setRevision(v => v + 1);
    } catch {
      const next = await recordPinFailure('project');
      setError(next > 0 ? `Incorrect PIN. Wait ${formatWait(next)} before trying again.` : 'Incorrect PIN or encrypted project could not be opened.');
      setPin('');
    } finally { setBusy(false); }
  };
  return <Modal visible={locked} transparent={false} animationType="fade" onRequestClose={() => navigation.goBack()}>
    <KeyboardSafeView style={[uiStyles.gate, { backgroundColor: colors.background }]}>
      <Text style={[{ color: colors.text }, uiStyles.title]}>Protected project</Text>
      <Text style={{ color: colors.textSecondary }}>Enter this project's PIN. You can use the same PIN for multiple individually protected projects and chats.</Text>
      <TextInput secureTextEntry keyboardType="number-pad" value={pin} onChangeText={v => setPin(v.replace(/\D/g,'').slice(0,12))}
        placeholder="4–12 digit PIN" placeholderTextColor={colors.textMuted} accessibilityLabel="Project PIN"
        style={[{ color: colors.text, borderColor: colors.border }, uiStyles.input]} />
      {!!error && <ErrorState message={String(error)} />}
      <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back to projects" style={uiStyles.backButton}><Text style={[{ color: colors.text }, uiStyles.backText]}>Back to projects</Text></TouchableOpacity>
      <TouchableOpacity disabled={busy || pin.length < 4} onPress={submit} accessibilityRole="button" accessibilityLabel={busy ? 'Unlocking project' : 'Unlock project'}
        accessibilityState={{ disabled: busy || pin.length < 4 }} style={[uiStyles.unlockButton, { backgroundColor: colors.primary }]}>
        <Text style={[uiStyles.unlockButtonText, { color: colors.onPrimary }]}>{busy ? 'Unlocking…' : 'Unlock project'}</Text>
      </TouchableOpacity>
    </KeyboardSafeView>
  </Modal>;
}

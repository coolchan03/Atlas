import { logIgnored } from '../utils/logIgnored';
import { KeyboardSafeView } from './KeyboardSafeView';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Modal, Text, TextInput, TouchableOpacity } from 'react-native';
import { useChatStore } from '../stores/chatStore';
import { onProtectedChatsRelocked, unlockChat } from '../stores/encryptedChatStorage';
import { useTheme } from '../theme';
import { useNavigation } from '@react-navigation/native';
import { formatWait, pinWaitRemaining, recordPinFailure, recordPinSuccess } from '../services/pinThrottle';
import { ErrorState } from './ErrorState';
import { FONT_SIZE, SPACING } from '../constants';
import { SIZES } from '../design/tokens';

const OPACITY_0_5 = 0.5;
const OPACITY_1 = 1;
const pinGateStyles = StyleSheet.create({
  gate: { flex: 1, justifyContent: 'center', padding: SPACING.xxl, gap: 18 },
  title: { fontSize: FONT_SIZE.displayLg, fontWeight: '400' },
  pinInput: { padding: SPACING.md, borderRadius: 9, borderWidth: 1 },
  backButton: { padding: 10, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  primaryButton: { padding: 14, minHeight: SIZES.touchTarget, justifyContent: 'center', borderRadius: 10 },
  primaryText: { textAlign: 'center', fontWeight: '400' },
  secondaryButton: { padding: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center', borderRadius: 10, borderWidth: 1 },
});


const unlocked = new Map<string, string>();
onProtectedChatsRelocked(() => unlocked.clear());

export function ChatPinGate({ conversationId }: { conversationId?: string | null }) {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const verifier = useChatStore(s => s.conversations.find(c => c.id === conversationId)?.pinVerifier);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    return onProtectedChatsRelocked(() => { setRevision(v => v + 1); setPin(''); });
  }, []);
  useEffect(() => { setPin(''); setError(''); }, [conversationId]);
  const locked = !!conversationId && !!verifier && unlocked.get(conversationId) !== verifier;
  void revision;
  const submit = async (unlockMatching = false) => {
    if (!conversationId || !verifier || busy) return;
    const wait = await pinWaitRemaining('chat');
    if (wait > 0) { setError(`Too many wrong PINs. Try again in ${formatWait(wait)}.`); return; }
    setBusy(true);
    try {
      // Native decryption checks the PIN and authenticates this specific item.
      await unlockChat(conversationId, pin);
      unlocked.set(conversationId, verifier);
      if (unlockMatching) {
        // The same PIN can protect any number of separately encrypted chats;
        // items with different PINs remain locked.
        for (const chat of useChatStore.getState().conversations) {
          if (!chat.pinVerifier || chat.id === conversationId || unlocked.get(chat.id) === chat.pinVerifier) continue;
          try { await unlockChat(chat.id, pin); unlocked.set(chat.id, chat.pinVerifier); } catch (skippedError) { /* different credential */ logIgnored('ChatPinGate.tsx line 54')(skippedError); }
        }
      }
      await recordPinSuccess('chat');
      setPin(''); setError(''); setRevision(v => v + 1);
    } catch {
      const next = await recordPinFailure('chat');
      setError(next > 0 ? `Incorrect PIN. Wait ${formatWait(next)} before trying again.` : 'Incorrect PIN or protected chat could not be opened.');
      setPin('');
    } finally { setBusy(false); }
  };
  return <Modal visible={locked} animationType="fade" onRequestClose={() => navigation.goBack()} transparent={false}>
    <KeyboardSafeView style={[pinGateStyles.gate, { backgroundColor: colors.background }]}>
      <Text style={[{ color: colors.text }, pinGateStyles.title]} accessibilityRole="header">Locked conversation</Text>
      <Text style={{ color: colors.textSecondary }}>Enter this chat's PIN to open it.</Text>
      <TextInput value={pin} onChangeText={v => setPin(v.replace(/\D/g, '').slice(0, 12))} secureTextEntry keyboardType="number-pad" placeholder="4–12 digit PIN" placeholderTextColor={colors.textMuted} accessibilityLabel="Chat PIN" style={[{ color: colors.text }, pinGateStyles.pinInput, { borderColor: colors.border }]} />
      {!!error && <ErrorState message={String(error)} />}
      <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back to chats" style={pinGateStyles.backButton}><Text style={[{ color: colors.text }, pinGateStyles.centerText]}>Back to chats</Text></TouchableOpacity>
      <TouchableOpacity disabled={busy || pin.length < 4} onPress={() => submit(false)} accessibilityRole="button" accessibilityLabel={busy ? 'Unlocking chat' : 'Unlock this chat'}
        accessibilityState={{ disabled: busy || pin.length < 4, busy }} style={[{ backgroundColor: colors.primary }, pinGateStyles.primaryButton, { opacity: busy ? OPACITY_0_5 : OPACITY_1 }]}>
        <Text style={[{ color: colors.background }, pinGateStyles.primaryText]}>{busy ? 'Unlocking…' : 'Unlock this chat'}</Text>
      </TouchableOpacity>
      <TouchableOpacity disabled={busy || pin.length < 4} onPress={() => submit(true)} accessibilityRole="button" accessibilityLabel="Unlock other chats using the same PIN"
        accessibilityState={{ disabled: busy || pin.length < 4, busy }} style={[pinGateStyles.secondaryButton, { borderColor: colors.border }]}>
        <Text style={[{ color: colors.text }, pinGateStyles.centerText]}>Unlock other chats using the same PIN</Text>
      </TouchableOpacity>
    </KeyboardSafeView>
  </Modal>;
}

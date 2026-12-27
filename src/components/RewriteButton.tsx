import React, { useState } from 'react';
import { StyleSheet, ActivityIndicator, Alert, Modal, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { ensureTextModel } from '../atlasTools/models';
import { completeSmallTask } from '../services/engines';
import { whatToTry } from '../utils/whatToTry';
import { scrim } from '../design/hues';
import { FONT_SIZE, SPACING } from '../constants';

const BACKGROUNDCOLOR_RGBA_0_0_0_0_4 = scrim(0.4);
const uiStyles = StyleSheet.create({
  trigger: { paddingHorizontal: SPACING.sm, justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: BACKGROUNDCOLOR_RGBA_0_0_0_0_4, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: SPACING.md, paddingBottom: 28, width: '100%', maxWidth: 720, alignSelf: 'center' },
  hint: { fontSize: FONT_SIZE.compact, padding: SPACING.sm },
  actionRow: { padding: 14, borderTopWidth: 1 },
  actionLabel: { fontSize: FONT_SIZE.subtitle },
});


/** Turns what the person typed into a clear prompt for an AI, without answering it or adding facts. */
export const IMPROVE_PROMPT = 'Rewrite it as a clear, complete request to an AI assistant, written as the user (first person). Say the goal first, then the context the user gave, any limits, and the form the answer should take (for example a numbered list, a table or code). Keep every fact the user gave and add no new facts. Where something important is missing, add a short placeholder in square brackets, like [your city]. Do not answer the request.';

export const ACTIONS: { label: string; instruction: string }[] = [
  { label: 'Better prompt for the AI', instruction: IMPROVE_PROMPT },
  { label: 'Fix grammar & spelling', instruction: 'Fix grammar, spelling and punctuation. Keep the wording and meaning otherwise the same.' },
  { label: 'Shorter', instruction: 'Make it shorter and clearer. Keep the meaning.' },
  { label: 'Longer / more detail', instruction: 'Expand it with a bit more detail, in the same voice.' },
  { label: 'More formal', instruction: 'Rewrite it in a polite, professional tone.' },
  { label: 'Friendlier', instruction: 'Rewrite it in a warm, friendly, casual tone.' },
  { label: 'More confident', instruction: 'Rewrite it to sound more confident and direct, without being rude.' },
  { label: 'Simpler words', instruction: 'Rewrite it with simple everyday words.' },
];

/** Composer button: rewrite what you typed with the local model, before sending. */
export function RewriteButton({ text, onResult, colors }: { text: string; onResult: (t: string) => void; colors: any }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (instruction: string) => {
    setOpen(false);
    setBusy(true);
    try {
      await ensureTextModel(null);
      const out: string = await completeSmallTask([
        { id: 's', role: 'system', content: `You rewrite the user's text. ${instruction} Reply with ONLY the rewritten text - no quotes, no explanations.`, timestamp: 0 },
        { id: 'u', role: 'user', content: text, timestamp: 0 },
      ], 'The model is busy. Try again in a moment.');
      const cleaned = out.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^["“](.*)["”]$/s, '$1');
      if (cleaned) onResult(cleaned);
    } catch (e: any) {
      Alert.alert('Could not rewrite', whatToTry(e));
    } finally { setBusy(false); }
  };

  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} disabled={busy} style={uiStyles.trigger} accessibilityLabel="Rewrite">
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="edit-3" size={18} color={colors.primary} />}
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setOpen(false)} style={uiStyles.backdrop}>
          <View style={[{ backgroundColor: colors.surface }, uiStyles.sheet]}>
            <Text style={[{ color: colors.textSecondary }, uiStyles.hint]}>Rewrite or improve your message before it is sent</Text>
            {ACTIONS.map((a) => (
              <TouchableOpacity key={a.label} onPress={() => run(a.instruction)} style={[uiStyles.actionRow, { borderTopColor: colors.border }]}>
                <Text style={[{ color: colors.text }, uiStyles.actionLabel]}>{a.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

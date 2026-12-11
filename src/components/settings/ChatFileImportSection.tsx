import React, { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import RNFS from 'react-native-fs';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useTheme } from '../../theme';
import { Button } from '../Button';
import { TYPOGRAPHY, SPACING } from '../../constants';
import { CHAT_FILE_LIMIT } from '../../imports/chatFile';
import { importChatFile } from '../../imports/importChatFile';
import { useAuthStore } from '../../stores/authStore';

/** Imports one chat from a Markdown or plain-text file that Atlas exported. Existing chats are left as they are. */
export function ChatFileImportSection() {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const locked = useAuthStore(s => s.isEnabled && s.isLocked);

  const choose = async () => {
    if (active.current) return;
    active.current = true; setBusy(true);
    try {
      const [file] = await pick({ mode: 'open', type: [types.plainText, types.allFiles], allowMultiSelection: false });
      if (!file) return;
      if (file.size != null && file.size > CHAT_FILE_LIMIT) throw new Error('That file is too large to be a chat.');
      const text = await RNFS.readFile(decodeURIComponent(file.uri).replace(/^file:\/\//, ''), 'utf8');
      const made = importChatFile(text);
      Alert.alert('Chat imported', `"${made.title}" was added to Chats with ${made.turns} messages. Existing chats were not changed.`);
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      Alert.alert('Could not import the chat', (e as Error).message);
    } finally {
      active.current = false; setBusy(false);
    }
  };

  return (
    <View style={[s.card, { borderColor: colors.border }]}>
      <Text style={[TYPOGRAPHY.h3, { color: colors.text }]}>Import a chat</Text>
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.textSecondary }]}>
        Choose a chat file exported from Atlas, in Markdown or plain text. It is added as a new chat. Dates are not kept: messages get the time they were imported.
      </Text>
      <Button title={busy ? 'Reading…' : 'Choose a chat file'} disabled={busy || locked} onPress={() => { void choose(); }} testID="chat-file-pick" />
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: SPACING.md, borderWidth: 1, borderRadius: 12, gap: SPACING.sm, marginVertical: SPACING.sm },
});

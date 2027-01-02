import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SPACING } from '../constants';
import { Button } from '../components/Button';
import { useChatStore } from '../stores/chatStore';
import { navigationRef } from '../utils/navigationRef';
import { reviewAnswer, sendFixesToCoder, useReviewHandoff } from './codeReviewHandoff';

/** Shown above the composer in a chat opened by "Review with team", once the team has answered. */
export const SendFixesBar: React.FC<{ conversationId: string | null | undefined }> = ({ conversationId }) => {
  const fromCoding = useReviewHandoff((s) => (conversationId ? !!s.origin[conversationId] : false));
  const answered = useChatStore((s) => !!conversationId && s.conversations.some((c) => c.id === conversationId && c.messages.some((m) => m.role === 'assistant')));
  if (!conversationId || !fromCoding || !answered || !reviewAnswer(conversationId)) return null;
  const press = () => {
    const codingChatId = sendFixesToCoder(conversationId);
    if (codingChatId && navigationRef.isReady()) navigationRef.navigate('Chat', { conversationId: codingChatId });
  };
  return (
    <View style={styles.row}>
      <Button title="Send fixes to Coder" variant="outline" size="small" onPress={press} testID="send-fixes-to-coder" />
    </View>
  );
};

const styles = StyleSheet.create({ row: { flexDirection: 'row', paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs } });

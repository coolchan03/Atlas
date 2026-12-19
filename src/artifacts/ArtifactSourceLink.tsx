import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { isPublicPinSource } from '../pins/privacy';
import type { ArtifactSource } from './model';
import { FONT_SIZE } from '../constants';

/**
 * Where an artifact came from, with a way back to that chat. A chat that is now private, PIN-protected or gone is not named,
 * so the artifact does not reveal it.
 */
export const ArtifactSourceLink: React.FC<{ source?: ArtifactSource }> = ({ source }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  if (!source) return null;
  const chat = conversations.find((c) => c.id === source.conversationId);
  if (!chat || !isPublicPinSource(source.conversationId, { conversations, projects })) {
    return <Text style={[styles.line, { color: colors.textMuted }]} testID="artifact-source-hidden">Made in a chat that is no longer available here.</Text>;
  }
  const open = () => navigation.navigate('Chat', { conversationId: chat.id });
  return (
    <View style={styles.row}>
      <Text style={[styles.line, styles.flex, { color: colors.textMuted }]} numberOfLines={1}>{`Made in "${chat.title || 'Untitled chat'}"`}</Text>
      <TouchableOpacity onPress={open} accessibilityRole="button" accessibilityLabel="Open the chat this artifact came from" testID="artifact-source-open">
        <Text style={{ color: colors.primary }}>Open chat</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 4 },
  line: { fontSize: FONT_SIZE.compact, paddingHorizontal: 12, paddingVertical: 4 },
  flex: { flex: 1 },
});

import React from 'react';
import { FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { EmptyState } from './EmptyState';

export interface ChatCandidate { id: string; title: string; projectName: string | null }

interface Props {
  visible: boolean;
  candidates: ChatCandidate[];
  onPick: (chatId: string) => void;
  onClose: () => void;
}

/** A list of chats that are not in this project yet. Tapping one files it here. The screen decides which chats are offered. */
export const AddExistingChatSheet: React.FC<Props> = ({ visible, candidates, onPick, onClose }) => {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="add-existing-chat-sheet">
          <Text style={[styles.title, { color: colors.text }]}>Add an existing chat</Text>
          {candidates.length === 0 ? (
            <EmptyState icon="message-circle" title="No other chats to add" body="Start another chat, then add it here." testID="add-existing-chat-empty" />
          ) : (
            <FlatList
              data={candidates}
              keyExtractor={(c) => c.id}
              renderItem={({ item }) => (
                <TouchableOpacity onPress={() => onPick(item.id)} style={[styles.row, { borderColor: colors.border }]} testID={`add-chat-${item.id}`} accessibilityRole="button" accessibilityLabel={`Add chat ${item.title}`}>
                  <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>{item.title}</Text>
                  <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>{item.projectName ? `In ${item.projectName}` : 'Not in a project'}</Text>
                </TouchableOpacity>
              )}
            />
          )}
          <Button title="Close" onPress={onClose} variant="outline" testID="add-existing-chat-close" />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 12, borderTopRightRadius: 12, borderWidth: 1, padding: SPACING.lg, maxHeight: '70%', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  row: { borderBottomWidth: 1, paddingVertical: SPACING.md, gap: SPACING.xs },
  rowTitle: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING } from '../constants';
import type { BulkChatAction } from './bulkChats';

/** The bar shown while chats are selected: archive (or unarchive), delete, and cancel. */
export const ChatBulkBar: React.FC<{ visible: boolean; count: number; showingArchived: boolean; onAction: (a: BulkChatAction) => void; onCancel: () => void }> = ({ visible, count, showingArchived, onAction, onCancel }) => {
  const { colors } = useTheme();
  if (!visible) return null;
  return (
    <View style={[styles.bar, { borderTopColor: colors.border }]} testID="chats-bulk-bar">
      <Text style={{ color: colors.text }}>{count} selected</Text>
      <View style={styles.actions}>
        <TouchableOpacity onPress={() => onAction(showingArchived ? 'unarchive' : 'archive')} disabled={!count} testID="bulk-archive" accessibilityLabel={showingArchived ? 'Unarchive selected' : 'Archive selected'}>
          <Icon name="archive" size={19} color={count ? colors.text : colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onAction('delete')} disabled={!count} testID="bulk-delete" accessibilityLabel="Delete selected">
          <Icon name="trash-2" size={19} color={count ? colors.error : colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity onPress={onCancel} testID="bulk-cancel" accessibilityLabel="Cancel selecting">
          <Text style={{ color: colors.text }}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: SPACING.md, borderTopWidth: 1 },
  actions: { flexDirection: 'row', gap: SPACING.md },
});

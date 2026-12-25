import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import type { BulkChatAction } from './bulkChats';

/** The bar shown while chats are selected: archive (or unarchive), delete, and cancel. */
export const ChatBulkBar: React.FC<{ visible: boolean; count: number; showingArchived: boolean; onAction: (a: BulkChatAction) => void; onCancel: () => void }> = ({ visible, count, showingArchived, onAction, onCancel }) => {
  const { colors } = useTheme();
  if (!visible) return null;
  const buttonStyle = [styles.iconButton, { borderColor: colors.border, backgroundColor: colors.surface }];
  return (
    <View style={[styles.bar, { borderTopColor: colors.border, backgroundColor: colors.background }]} testID="chats-bulk-bar">
      <Text style={{ color: colors.text }}>{count} selected</Text>
      <View style={styles.actions}>
        <TouchableOpacity onPress={() => onAction(showingArchived ? 'unarchive' : 'archive')} disabled={!count} testID="bulk-archive"
          accessibilityRole="button" accessibilityLabel={showingArchived ? 'Unarchive selected' : 'Archive selected'} style={buttonStyle}>
          <Icon name="archive" size={21} color={count ? colors.text : colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onAction('delete')} disabled={!count} testID="bulk-delete"
          accessibilityRole="button" accessibilityLabel="Delete selected" style={buttonStyle}>
          <Icon name="trash-2" size={21} color={count ? colors.error : colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity onPress={onCancel} testID="bulk-cancel" accessibilityRole="button" accessibilityLabel="Cancel selecting"
          style={[styles.cancelButton, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={{ color: colors.text }}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: SPACING.md, borderTopWidth: 1, gap: SPACING.sm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  iconButton: { minWidth: SIZES.touchTarget + 8, minHeight: SIZES.touchTarget + 8, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { minHeight: SIZES.touchTarget + 8, paddingHorizontal: SPACING.md, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});

/** The Chats header: on a phone Atlantis, the page name and the actions share one row; wider windows keep the classic header. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { AppTopHeader } from '../components/AppTopHeader';
import { createStyles } from './ChatsListScreen.styles';

export interface ChatsTopBarProps {
  phone: boolean;
  showArchived: boolean;
  vaultOpen: boolean;
  hideLocked: boolean;
  searchOpen: boolean;
  onCloseVault: () => void;
  onOpenVaultPrompt: () => void;
  onToggleSearch: () => void;
  onNewCoding: () => void;
  onNewPrivate: () => void;
  onToggleArchived: () => void;
}

export const ChatsTopBar: React.FC<ChatsTopBarProps> = ({ phone, showArchived, vaultOpen, hideLocked, searchOpen, onCloseVault, onOpenVaultPrompt, onToggleSearch, onNewCoding, onNewPrivate, onToggleArchived }) => {
  const { colors } = useTheme();
  const themed = useThemedStyles(createStyles);
  const title = showArchived ? 'Archived chats' : vaultOpen && hideLocked ? 'Chats + vault' : 'Chats';
  // Long-press the title to open or close the hidden PIN-locked chats (the vault).
  const onLongPress = () => (vaultOpen ? onCloseVault() : onOpenVaultPrompt());
  const searchButton = (
    <TouchableOpacity onPress={onToggleSearch} accessibilityLabel={searchOpen ? 'Close chat search' : 'Search chats'} style={styles.button}>
      <Icon name={searchOpen ? 'x' : 'search'} size={19} color={colors.textMuted} />
    </TouchableOpacity>
  );
  const newCoding = (
    <TouchableOpacity onPress={onNewCoding} testID="new-coding-chat" accessibilityLabel="New coding chat" style={styles.button}>
      <Icon name="code" size={19} color={colors.textMuted} />
    </TouchableOpacity>
  );
  const newPrivate = (
    <TouchableOpacity onPress={onNewPrivate} testID="new-private-chat" accessibilityLabel="New private chat (not saved)" style={styles.button}>
      <Icon name="eye-off" size={19} color={colors.textMuted} />
    </TouchableOpacity>
  );
  const archive = (
    <TouchableOpacity onPress={onToggleArchived} accessibilityLabel={showArchived ? 'Show current chats' : 'Show archived chats'} style={styles.button}>
      <Icon name={showArchived ? 'inbox' : 'archive'} size={19} color={colors.textMuted} />
    </TouchableOpacity>
  );
  if (phone) {
    return <AppTopHeader title={title} testID="chats-top-header" onTitleLongPress={onLongPress} actions={<>{searchButton}{newCoding}{newPrivate}{archive}</>} />;
  }
  return (
    <View style={themed.header}>
      <TouchableOpacity onLongPress={onLongPress} delayLongPress={600} activeOpacity={1} accessibilityHint="Long press to open or close locked chats">
        <Text style={themed.title}>{title}</Text>
      </TouchableOpacity>
      {searchButton}
      {newCoding}
      {newPrivate}
      {archive}
    </View>
  );
};

const styles = StyleSheet.create({
  button: { padding: 8 },
});

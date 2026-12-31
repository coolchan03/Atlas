/** The Chats header: on a phone Atlantis, the page name and the actions share one row; wider windows keep the classic header. */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { SIZES } from '../design/tokens';
import { AppTopHeader } from '../components/AppTopHeader';
import { AppSheet } from '../components/AppSheet';
import { PhoneActionList, type PhoneAction } from '../phone/PhoneActionSheet';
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
  onNewChat: () => void;
  onNewCoding: () => void;
  onNewPrivate: () => void;
  onToggleArchived: () => void;
}

export const ChatsTopBar: React.FC<ChatsTopBarProps> = ({ phone, showArchived, vaultOpen, hideLocked, searchOpen, onCloseVault, onOpenVaultPrompt, onToggleSearch, onNewChat, onNewCoding, onNewPrivate, onToggleArchived }) => {
  const { colors } = useTheme();
  const themed = useThemedStyles(createStyles);
  const [moreOpen, setMoreOpen] = useState(false);
  const title = showArchived ? 'Archived chats' : vaultOpen && hideLocked ? 'Chats + vault' : 'Chats';
  // Long-press the title to open or close the hidden PIN-locked chats (the vault).
  const onLongPress = () => (vaultOpen ? onCloseVault() : onOpenVaultPrompt());
  type HeaderButton = { onPress: () => void; label: string; icon: string; testID?: string };
  const button = ({ onPress, label, icon, testID }: HeaderButton) => (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={styles.button}>
      <Icon name={icon} size={19} color={colors.textSecondary} />
    </TouchableOpacity>
  );
  const searchButton = button({ onPress: onToggleSearch, label: searchOpen ? 'Close chat search' : 'Search chats', icon: searchOpen ? 'x' : 'search' });
  const newChat = (
    <TouchableOpacity onPress={onNewChat} accessibilityRole="button" accessibilityLabel="New chat" testID="chats-new-chat-header" style={styles.button}>
      <Icon name="plus" size={21} color={colors.primary} />
    </TouchableOpacity>
  );
  const newCoding = button({ onPress: onNewCoding, label: 'New coding chat', icon: 'code', testID: 'new-coding-chat' });
  const newPrivate = button({ onPress: onNewPrivate, label: 'New private chat (not saved)', icon: 'eye-off', testID: 'new-private-chat' });
  const archive = button({ onPress: onToggleArchived, label: showArchived ? 'Show current chats' : 'Show archived chats', icon: showArchived ? 'inbox' : 'archive' });
  if (phone) {
    // The phone keeps New chat and Search beside one sheet, so the header stays one calm row next to the emergency shortcut.
    const moreActions: PhoneAction[] = [
      { id: 'new-coding', label: 'New coding chat', icon: 'code', hint: 'Start a chat with the coding tools', onPress: onNewCoding },
      { id: 'new-private', label: 'New private chat', icon: 'eye-off', hint: 'Not saved. It is gone when you close it', onPress: onNewPrivate },
      { id: 'archive', label: showArchived ? 'Show current chats' : 'Archived chats', icon: showArchived ? 'inbox' : 'archive', hint: showArchived ? 'Back to current chats' : 'Chats you put away', onPress: onToggleArchived },
    ];
    return (
      <>
        <AppTopHeader
          title={title}
          testID="chats-top-header"
          onTitleLongPress={onLongPress}
          titleLongPressHint="Opens or closes locked chats"
          actions={<>{newChat}{searchButton}{button({ onPress: () => setMoreOpen(true), label: 'More chat actions', icon: 'more-horizontal', testID: 'chats-more-actions' })}</>}
        />
        <AppSheet visible={moreOpen} onClose={() => setMoreOpen(false)} enableDynamicSizing title="Chats">
          <PhoneActionList actions={moreActions} onDone={() => setMoreOpen(false)} />
        </AppSheet>
      </>
    );
  }
  return (
    <View style={themed.header}>
      {/* The title takes the spare width, so on a tablet or PC the buttons sit together at the right, not spread across. */}
      <TouchableOpacity
        style={styles.titleBox}
        onLongPress={onLongPress}
        delayLongPress={600}
        activeOpacity={1}
        accessible
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Opens or closes locked chats"
        accessibilityActions={[{ name: 'longpress', label: 'Opens or closes locked chats' }]}
        onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') onLongPress(); }}
      >
        <Text style={themed.title}>{title}</Text>
      </TouchableOpacity>
      {newChat}
      {searchButton}
      {newCoding}
      {newPrivate}
      {archive}
    </View>
  );
};

const styles = StyleSheet.create({
  titleBox: { flex: 1, justifyContent: 'center', minHeight: SIZES.touchTarget },
  button: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
});

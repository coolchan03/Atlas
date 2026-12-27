/* eslint-disable max-params -- Legacy dialog styles and compact action helper use dynamic theme tokens. */
/**
 * One long-press menu for a chat, shared by every chat list (Home recents, Chats tab,
 * project chats, an open chat): rename, pin, share, set/remove PIN, archive, delete. Lists call `open(chat)` and
 * render `element` once; the dialogs live here so every list offers the same options.
 */
import { shareItem } from '../utils/shareItem';
import React, { useRef, useState } from 'react';
import { Alert, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AppSheet } from './AppSheet';
import { PrivacyLogSheet } from './PrivacyLogSheet';
import { UsageSheet } from './UsageSheet';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from './CustomAlert';
import { useTheme } from '../theme';
import { useChatStore } from '../stores';
import { protectChat, permanentlyUnprotectChat } from '../stores/encryptedChatStorage';
import { deleteChatWithUndo } from '../chats/undoDelete';
import { chatContextFor } from '../chats/chatContext';
import type { Conversation } from '../types';
import { conversationToPlainText, hasShareableTurns } from '../utils/chatExport';
import { chatDocumentMarkdown, chooseAndWriteWordDocument } from '../services/chatDocument';
import { safeFileName, saveMarkdown, saveText } from '../study/exportFiles';
import { whatToTry } from '../utils/whatToTry';
import { chatWorkMenu } from '../chats/chatWorkMenu';
import { scrim } from '../design/hues';

import { FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';

/** `onDeleted` runs after a chat is deleted (an open chat uses it to leave the screen). */
const PIN_INPUT_LABELS = { set: 'New chat PIN', remove: 'Current chat PIN' } as const;

export function useChatOptions(opts?: { onDeleted?: (conversationId: string) => void }): { open: (c: Conversation) => void; confirmDelete: (c: Conversation) => void; element: React.ReactElement } {
  const { colors } = useTheme();
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [menuTarget, setMenuTarget] = useState<Conversation | null>(null);
  const afterMenuClose = useRef<(() => void) | null>(null);
  const finishMenu = (next?: () => void) => {
    afterMenuClose.current = next ?? null;
    setMenuTarget(null);
  };
  const [renameTitle, setRenameTitle] = useState('');
  const [pinTarget, setPinTarget] = useState<Conversation | null>(null);
  const [pinAction, setPinAction] = useState<'set' | 'remove'>('set');
  const [newPin, setNewPin] = useState('');
  const [newPin2, setNewPin2] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [privacyTarget, setPrivacyTarget] = useState<Conversation | null>(null);
  const [usageTarget, setUsageTarget] = useState<Conversation | null>(null);

  const closePin = () => { setPinTarget(null); setNewPin(''); setNewPin2(''); };
  const savePin = async () => {
    if (!pinTarget || pinBusy) return;
    if (!/^[0-9]{4,12}$/.test(newPin)) { Alert.alert('PIN', 'Enter 4-12 digits.'); return; }
    if (pinAction === 'set' && newPin !== newPin2) { Alert.alert('PIN', 'The two PINs do not match.'); return; }
    setPinBusy(true);
    try {
      // Remove: decrypt, verify a readable plaintext write, then revoke this chat's key.
      if (pinAction === 'remove') await permanentlyUnprotectChat(pinTarget.id, newPin);
      else await protectChat(pinTarget.id, newPin);
      closePin();
    } catch (e: any) { Alert.alert('PIN update failed', whatToTry(e)); }
    finally { setPinBusy(false); }
  };

  const deleteAlert = (conversation: Conversation) => (showAlert(
      'Delete Chat',
      `Delete "${conversation.pinVerifier ? 'Locked conversation' : conversation.title}"? This will also delete all images generated in this chat.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => { deleteChatWithUndo(conversation.id); opts?.onDeleted?.(conversation.id); } },
      ],
    ));
  // An ordinary chat is deleted at once and can be undone for a few seconds; a locked or private chat asks first.
  const confirmDelete = (conversation: Conversation) => {
    if (conversation.pinVerifier || conversation.isPrivate) { setAlertState(deleteAlert(conversation)); return; }
    deleteChatWithUndo(conversation.id);
    opts?.onDeleted?.(conversation.id);
  };

  const open = (conversation: Conversation) => setMenuTarget(conversation);
  const menuAction = (icon: string, label: string, action: () => void, destructive = false) => (
    <TouchableOpacity key={label} accessibilityRole="button" testID={`chat-option-${  label.toLowerCase().replace(/\s+/g, '-')}`}
      onPress={action} style={staticStyles.h1}>
      <Icon name={icon} size={20} color={destructive ? colors.error : colors.textSecondary} />
      <Text style={[staticStyles.h2, { color: destructive ? colors.error : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );

  const box = { backgroundColor: colors.surface, padding: 20, borderRadius: 14, gap: 14 } as const;
  const backdrop = { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: scrim(0.55) } as const;
  const input = { color: colors.text, borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: 8 } as const;

  const element = (
    <>
      <PrivacyLogSheet visible={!!privacyTarget} conversationId={privacyTarget?.id ?? ''} onClose={() => setPrivacyTarget(null)} />
      <UsageSheet visible={!!usageTarget} conversationId={usageTarget?.id ?? ''} projectId={usageTarget?.projectId} onClose={() => setUsageTarget(null)} />
      <AppSheet visible={!!menuTarget} title="Chat options" enableDynamicSizing
        onClose={() => setMenuTarget(null)}
        onClosed={() => { const action = afterMenuClose.current; afterMenuClose.current = null; action?.(); }}>
        {menuTarget && (
          <View style={staticStyles.h3}>
            <Text numberOfLines={1} style={[staticStyles.h4, { color: colors.textMuted }]}>
              {menuTarget.pinVerifier ? 'Locked conversation' : menuTarget.title}
            </Text>
            {menuAction('info', 'What this chat uses', () => finishMenu(() => Alert.alert('What this chat uses', chatContextFor(menuTarget).join('\n'))))}
            {menuAction('shield', 'Privacy log', () => finishMenu(() => setPrivacyTarget(menuTarget)))}
            {menuAction('bar-chart-2', 'Usage and cost', () => finishMenu(() => setUsageTarget(menuTarget)))}
            {menuAction('edit-2', 'Rename', () => finishMenu(() => {
              setRenameTitle(menuTarget.title); setRenameTarget(menuTarget);
            }))}
            {menuAction('star', menuTarget.isPinned ? 'Unpin from top' : 'Pin to top', () => {
              useChatStore.getState().setConversationPinned(menuTarget.id, !menuTarget.isPinned);
              finishMenu();
            })}
            {hasShareableTurns(menuTarget) && menuAction('download', 'Save as Markdown', () => finishMenu(() => {
              saveMarkdown(safeFileName(menuTarget.title || 'Chat', 'md'), chatDocumentMarkdown(menuTarget))
                .catch((e) => Alert.alert('Could not save', whatToTry(e)));
            }))}
            {hasShareableTurns(menuTarget) && menuAction('file-text', 'Save as text file', () => finishMenu(() => {
              saveText(safeFileName(menuTarget.title || 'Chat', 'txt'), conversationToPlainText(menuTarget))
                .catch((e) => Alert.alert('Could not save', whatToTry(e)));
            }))}
            {hasShareableTurns(menuTarget) && menuAction('file', 'Save as Word document', () => finishMenu(() => {
              chooseAndWriteWordDocument(menuTarget.title || 'Chat', chatDocumentMarkdown(menuTarget))
                .then((file) => (file ? shareItem({ title: menuTarget.title, file }) : null))
                .catch((e) => Alert.alert('Could not save the Word document', whatToTry(e)));
            }))}
            {hasShareableTurns(menuTarget) && menuAction('book', 'Summarise or write a book', () => finishMenu(() => chatWorkMenu(menuTarget)))}
            {hasShareableTurns(menuTarget) && menuAction('share-2', 'Share to an app', () => finishMenu(() => {
              void shareItem({ title: menuTarget.title, text: chatDocumentMarkdown(menuTarget) });
            }))}
            {menuAction(menuTarget.pinVerifier ? 'unlock' : 'lock',
              menuTarget.pinVerifier ? 'Remove chat PIN' : 'Set chat PIN', () => finishMenu(() => {
                setPinAction(menuTarget.pinVerifier ? 'remove' : 'set');
                setNewPin(''); setNewPin2(''); setPinTarget(menuTarget);
              }))}
            {menuAction('archive', menuTarget.isArchived ? 'Unarchive' : 'Archive', () => {
              useChatStore.getState().setConversationArchived(menuTarget.id, !menuTarget.isArchived);
              finishMenu();
            })}
            <View style={[staticStyles.h5, { backgroundColor: colors.border }]} />
            {menuAction('trash-2', 'Delete', () => finishMenu(() => confirmDelete(menuTarget)), true)}
          </View>
        )}
      </AppSheet>
      <Modal visible={!!pinTarget} transparent animationType="fade" onRequestClose={closePin}>
        <View style={backdrop}>
          <View style={box}>
            <Text style={[styles.title, { color: colors.text }]}>{pinAction === 'remove' ? 'Remove chat PIN' : 'Set a chat PIN'}</Text>
            <Text style={{ color: colors.textSecondary }}>{pinAction === 'remove' ? 'Enter the current PIN to permanently remove encryption. The conversation will be saved normally afterward.' : 'Encrypt only this conversation with its own Android Keystore key. You can use the same PIN on other protected chats.'}</Text>
            <TextInput value={newPin} onChangeText={v => setNewPin(v.replace(/\D/g, '').slice(0, 12))} placeholder="4-12 digits" placeholderTextColor={colors.textMuted} secureTextEntry keyboardType="number-pad" style={input} testID="chat-pin-input" accessibilityLabel={PIN_INPUT_LABELS[pinAction]} />
            {pinAction === 'set' && <TextInput value={newPin2} onChangeText={v => setNewPin2(v.replace(/\D/g, '').slice(0, 12))} placeholder="Type the PIN again" placeholderTextColor={colors.textMuted} secureTextEntry keyboardType="number-pad" style={input} testID="chat-pin-confirm" accessibilityLabel="Confirm chat PIN" />}
            {pinAction === 'set' && <Text style={[styles.note, { color: colors.textMuted }]}>If you forget this PIN the chat cannot be recovered.</Text>}
            <View style={styles.buttons}>
              <TouchableOpacity onPress={closePin} style={staticStyles.dialogButton} accessibilityRole="button" accessibilityLabel="Cancel"><Text style={{ color: colors.text }}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity disabled={pinBusy} onPress={savePin} style={staticStyles.dialogButton} accessibilityRole="button" accessibilityLabel={pinAction === 'remove' ? 'Remove PIN' : 'Set PIN'}><Text style={{ color: colors.primary }}>{pinAction === 'remove' ? 'Remove PIN' : 'Set PIN'}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={!!renameTarget} transparent animationType="fade" onRequestClose={() => setRenameTarget(null)}>
        <View style={backdrop}>
          <View style={box}>
            <Text style={[styles.title, { color: colors.text }]}>Rename chat</Text>
            <TextInput value={renameTitle} onChangeText={setRenameTitle} maxLength={100} autoFocus selectTextOnFocus style={input} testID="chat-rename-input" accessibilityLabel="Chat name" />
            <View style={styles.buttons}>
              <TouchableOpacity onPress={() => setRenameTarget(null)} style={staticStyles.dialogButton} accessibilityRole="button" accessibilityLabel="Cancel"><Text style={{ color: colors.text }}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => { if (renameTarget) useChatStore.getState().renameConversation(renameTarget.id, renameTitle); setRenameTarget(null); }} style={staticStyles.dialogButton} accessibilityRole="button" accessibilityLabel="Save"><Text style={{ color: colors.primary }}>Save</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <CustomAlert
        visible={alertState.visible}
        title={alertState.title}
        message={alertState.message}
        buttons={alertState.buttons}
        onClose={() => setAlertState(hideAlert())}
      />
    </>
  );

  return { open, confirmDelete, element };
}

const styles = StyleSheet.create({
  title: { fontSize: FONT_SIZE.title },
  note: { fontSize: FONT_SIZE.small },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 18 },
});

const staticStyles = StyleSheet.create({
  h1: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: SIZES.touchTarget + 8, paddingVertical: 14, paddingHorizontal: 20 },
  h2: { fontSize: FONT_SIZE.subtitle },
  dialogButton: { minHeight: SIZES.touchTarget, minWidth: 64, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  h3: { paddingBottom: 12 },
  h4: { paddingHorizontal: 20, paddingBottom: 7 },
  h5: { height: 1, marginVertical: 7 },
});

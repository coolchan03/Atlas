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
import { useChatStore, useProjectStore } from '../stores';
import { protectChat, permanentlyUnprotectChat } from '../stores/encryptedChatStorage';
import { ChatMoveProjectModal } from '../chats/ChatMoveProjectModal';
import type { MenuItem } from '../windowsHost/ContextMenu';
import { deleteChatWithUndo } from '../chats/undoDelete';
import { chatContextFor } from '../chats/chatContext';
import type { Conversation, Project } from '../types';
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

interface ChatMenuActions {
  rename: (c: Conversation) => void;
  pin: (c: Conversation) => void;
  exportMarkdown: (c: Conversation) => void;
  move: (c: Conversation) => void;
  remove: (c: Conversation) => void;
}

/** Right-click menu items for a chat row. Private chats cannot move; locked placeholders have no turns to export. */
function buildChatMenuItems(c: Conversation, actions: ChatMenuActions): MenuItem[] {
  const items: MenuItem[] = [
    { label: 'Rename', onPress: () => actions.rename(c) },
    { label: c.isPinned ? 'Unpin from top' : 'Pin to top', onPress: () => actions.pin(c) },
  ];
  if (hasShareableTurns(c)) items.push({ label: 'Export as Markdown', onPress: () => actions.exportMarkdown(c) });
  if (!c.isPrivate) items.push({ label: 'Move to project', onPress: () => actions.move(c) });
  items.push({ label: 'Delete', onPress: () => actions.remove(c), danger: true });
  return items;
}

function projectList(projects: Project[] | undefined): Project[] {
  return Array.isArray(projects) ? projects : [];
}

function saveChatMarkdown(conversation: Conversation): void {
  saveMarkdown(safeFileName(conversation.title || 'Chat', 'md'), chatDocumentMarkdown(conversation))
    .catch((e) => Alert.alert('Could not save', whatToTry(e)));
}



function deleteChatAlert(conversation: Conversation, onDeleted?: (id: string) => void) {
  const name = conversation.pinVerifier ? 'Locked conversation' : conversation.title;
  return showAlert(
    'Delete Chat',
    `Delete "${name}"? This will also delete all images generated in this chat.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { deleteChatWithUndo(conversation.id); onDeleted?.(conversation.id); } },
    ],
  );
}


type OptionColors = ReturnType<typeof useTheme>['colors'];

/** The Move to project row; hidden for private chats because they cannot belong to a project. */
function MoveProjectAction({ conversation, colors, onPress }: { conversation: Conversation; colors: OptionColors; onPress: () => void }) {
  if (conversation.isPrivate) return null;
  return (
    <TouchableOpacity accessibilityRole="button" testID="chat-option-move-to-project" onPress={onPress} style={staticStyles.h1} accessibilityLabel="Move chat to a project">
      <Icon name="folder" size={20} color={colors.textSecondary} />
      <Text style={[staticStyles.h2, { color: colors.text }]}>Move to project</Text>
    </TouchableOpacity>
  );
}

/** Tracks which chat is being moved and applies the project change with a plain error message. */
function useChatMoveProject() {
  const [moveTarget, setMoveTarget] = useState<Conversation | null>(null);
  const start = (conversation: Conversation) => setMoveTarget(conversation);
  const close = () => setMoveTarget(null);
  const moveTo = (projectId: string | null) => {
    if (!moveTarget) return;
    try {
      useChatStore.getState().setConversationProject(moveTarget.id, projectId);
      setMoveTarget(null);
    } catch (e) {
      Alert.alert('Could not move chat', whatToTry(e));
    }
  };
  return { moveTarget, start, close, moveTo };
}

export function useChatOptions(opts?: { onDeleted?: (conversationId: string) => void }): {
  open: (c: Conversation) => void;
  confirmDelete: (c: Conversation) => void;
  contextMenuItems: (c: Conversation) => MenuItem[];
  element: React.ReactElement;
} {
  const { colors } = useTheme();
  const projects = projectList(useProjectStore((s) => s.projects));
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [menuTarget, setMenuTarget] = useState<Conversation | null>(null);
  const afterMenuClose = useRef<(() => void) | undefined>(undefined);
  const finishMenu = (next?: () => void) => {
    afterMenuClose.current = next;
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
  const move = useChatMoveProject();
  const { moveTarget } = move;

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

  // An ordinary chat is deleted at once and can be undone for a few seconds; a locked or private chat asks first.
  const confirmDelete = (conversation: Conversation) => {
    if (conversation.pinVerifier || conversation.isPrivate) { setAlertState(deleteChatAlert(conversation, opts?.onDeleted)); return; }
    deleteChatWithUndo(conversation.id);
    opts?.onDeleted?.(conversation.id);
  };

  const open = (conversation: Conversation) => setMenuTarget(conversation);
  const startRename = (conversation: Conversation) => { setRenameTitle(conversation.title); setRenameTarget(conversation); };
  const contextMenuItems = (conversation: Conversation): MenuItem[] => buildChatMenuItems(conversation, {
    rename: startRename,
    pin: (c) => useChatStore.getState().setConversationPinned(c.id, !c.isPinned),
    exportMarkdown: saveChatMarkdown,
    move: move.start,
    remove: confirmDelete,
  });
  const menuAction = (icon: string, label: string, action: () => void, destructive = false) => (
    <TouchableOpacity key={label} accessibilityRole="button" testID={`chat-option-${  label.toLowerCase().replace(/\s+/g, '-')}`}
      onPress={action} style={staticStyles.h1} accessibilityLabel={`${label}${destructive ? ", destructive" : ""}`}>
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
        onClosed={() => { const action = afterMenuClose.current; afterMenuClose.current = undefined; action?.(); }}>
        {menuTarget && (
          <View style={staticStyles.h3}>
            <Text numberOfLines={1} style={[staticStyles.h4, { color: colors.textMuted }]}>
              {menuTarget.pinVerifier ? 'Locked conversation' : menuTarget.title}
            </Text>
            {menuAction('info', 'What this chat uses', () => finishMenu(() => Alert.alert('What this chat uses', chatContextFor(menuTarget).join('\n'))))}
            {menuAction('shield', 'Privacy log', () => finishMenu(() => setPrivacyTarget(menuTarget)))}
            {menuAction('bar-chart-2', 'Usage and cost', () => finishMenu(() => setUsageTarget(menuTarget)))}
            {menuAction('edit-2', 'Rename', () => finishMenu(() => startRename(menuTarget)))}
            {menuAction('star', menuTarget.isPinned ? 'Unpin from top' : 'Pin to top', () => {
              useChatStore.getState().setConversationPinned(menuTarget.id, !menuTarget.isPinned);
              finishMenu();
            })}
            <MoveProjectAction conversation={menuTarget} colors={colors} onPress={() => finishMenu(() => move.start(menuTarget))} />
            {hasShareableTurns(menuTarget) && menuAction('download', 'Save as Markdown', () => finishMenu(() => saveChatMarkdown(menuTarget)))}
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
      <ChatMoveProjectModal
        chat={moveTarget}
        projects={projects}
        onSelect={move.moveTo}
        onClose={move.close}
      />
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

  return { open, confirmDelete, contextMenuItems, element };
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

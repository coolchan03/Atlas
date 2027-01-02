import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme';
import { createStyles } from './UndoBar.styles';
import { subscribeUndo, undoableChat, undoDeleteChat } from './undoDelete';
import { subscribeUndoMerge, undoableMerge, undoMerge } from './undoMerge';
import { subscribeProjectUndo, undoableProjectName, undoDeleteProject } from '../projects/undoProjectDelete';
import { bulkUndoLabel, subscribeBulkUndo, undoableBulk, undoBulkNow } from './undoBulkChats';
import { subscribeChatEditUndo, undoableChatEdit, undoChatEditNow } from '../services/undo/chatUndo';

/** "Chat deleted. Undo" for a few seconds after a chat is deleted. Mounted once, above every screen. */
export const UndoBar: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState(undoableChat());
  const [merged, setMerged] = useState(undoableMerge());
  const [project, setProject] = useState(undoableProjectName());
  const [bulk, setBulk] = useState(undoableBulk());
  const [edited, setEdited] = useState(undoableChatEdit());
  useEffect(() => subscribeChatEditUndo(() => setEdited(undoableChatEdit())), []);
  useEffect(() => subscribeProjectUndo(() => setProject(undoableProjectName())), []);
  useEffect(() => subscribeBulkUndo(() => setBulk(undoableBulk())), []);
  useEffect(() => subscribeUndo(() => setChat(undoableChat())), []);
  useEffect(() => subscribeUndoMerge(() => setMerged(undoableMerge())), []);
  if (!chat && project) {
    return (
      <View style={[styles.bar, { bottom: insets.bottom + 72 }]} testID="undo-project-bar">
        <Text style={styles.text} numberOfLines={1}>{`Project "${project}" deleted`}</Text>
        <TouchableOpacity onPress={undoDeleteProject} testID="undo-project" accessibilityRole="button" accessibilityLabel="Undo project delete"><Text style={styles.undo}>UNDO</Text></TouchableOpacity>
      </View>
    );
  }
  if (!chat && edited) {
    return (
      <View style={[styles.bar, { bottom: insets.bottom + 72 }]} testID="undo-edit-bar">
        <Text style={styles.text} numberOfLines={1}>Message edited</Text>
        <TouchableOpacity onPress={() => undoChatEditNow()} testID="undo-edit" accessibilityRole="button" accessibilityLabel="Undo message edit"><Text style={styles.undo}>UNDO</Text></TouchableOpacity>
      </View>
    );
  }
  if (!chat && merged) {
    return (
      <View style={[styles.bar, { bottom: insets.bottom + 72 }]} testID="undo-merge-bar">
        <Text style={styles.text} numberOfLines={1}>{merged === 1 ? '2 chats merged' : `${merged} chats merged away`}</Text>
        <TouchableOpacity onPress={undoMerge} testID="undo-merge" accessibilityRole="button" accessibilityLabel="Undo merge"><Text style={styles.undo}>UNDO</Text></TouchableOpacity>
      </View>
    );
  }
  if (!chat && bulk) {
    return (
      <View style={[styles.bar, { bottom: insets.bottom + 72 }]} testID="undo-bulk-bar">
        <Text style={styles.text} numberOfLines={1}>{bulkUndoLabel(bulk.kind, bulk.count)}</Text>
        <TouchableOpacity onPress={() => undoBulkNow()} testID="undo-bulk" accessibilityRole="button" accessibilityLabel="Undo bulk action"><Text style={styles.undo}>UNDO</Text></TouchableOpacity>
      </View>
    );
  }
  if (!chat) return null;
  return (
    <View style={[styles.bar, { bottom: insets.bottom + 72 }]} testID="undo-bar">
      <Text style={styles.text} numberOfLines={1}>Chat deleted</Text>
      <TouchableOpacity onPress={undoDeleteChat} testID="undo-delete" accessibilityRole="button" accessibilityLabel="Undo delete"><Text style={styles.undo}>UNDO</Text></TouchableOpacity>
    </View>
  );
};

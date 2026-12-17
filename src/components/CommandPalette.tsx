import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useCommandPaletteOpen } from '../navigation/commandPaletteOpen';
import { PALETTE_ITEMS, runPaletteItem, shortcutLabel } from '../navigation/shortcutActions';
import { KIND_LABELS, itemEntries, rankPaletteItems, stepSelection, type PaletteItem } from '../navigation/commandPalette';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { useArtifacts } from '../artifacts/store';
import { useChatPrefs, useVaultSession, visibleConversations } from '../atlasTools/chatPrefs';

/**
 * Keyboard-opened list of app actions and screens that also finds chats, projects and artifacts by name. Filters as you type;
 * the arrow keys move the highlight, Enter runs it, a click runs any row. Actions show their keyboard shortcut.
 */
export const CommandPalette: React.FC = () => {
  const { colors } = useTheme();
  const open = useCommandPaletteOpen((s) => s.open);
  const setOpen = useCommandPaletteOpen((s) => s.setOpen);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const conversations = useChatStore((s) => s.conversations);
  const hideLocked = useChatPrefs((s) => s.hideLockedChats);
  const vaultOpen = useVaultSession((s) => s.open);
  const projects = useProjectStore((s) => s.projects);
  const artifacts = useArtifacts((s) => s.artifacts);
  const rows = useMemo(() => {
    if (!open) return [];
    // Chats and the rest are found only by typing, so the opening list stays the short list of commands.
    const items = query.trim() ? [...PALETTE_ITEMS, ...itemEntries({ chats: visibleConversations(conversations, hideLocked, vaultOpen), projects, artifacts })] : PALETTE_ITEMS;
    return rankPaletteItems(items, query);
  }, [open, query, conversations, hideLocked, vaultOpen, projects, artifacts]);

  const close = () => {
    setQuery('');
    setSelected(0);
    setOpen(false);
  };

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    close();
    runPaletteItem(item.id);
  };

  const onKey = (key: string) => {
    if (key === 'ArrowDown') setSelected((i) => stepSelection(i, rows.length, 1));
    else if (key === 'ArrowUp') setSelected((i) => stepSelection(i, rows.length, -1));
    else if (key === 'Escape') close();
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={close} testID="command-palette-backdrop">
        <Pressable style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => undefined}>
          <TextInput
            value={query}
            onChangeText={(q) => { setQuery(q); setSelected(0); }}
            onKeyPress={(e) => onKey(e.nativeEvent.key)}
            onSubmitEditing={() => run(rows[selected])}
            accessibilityLabel="Type a command, or the name of a chat, project or artifact"
            placeholder="Type a command or a name"
            placeholderTextColor={colors.textMuted}
            autoFocus
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            testID="command-palette-input"
          />
          <FlatList
            data={rows}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[styles.empty, { color: colors.textMuted }]}>No match</Text>}
            renderItem={({ item, index }) => {
              const keys = shortcutLabel(item.id);
              const on = index === selected;
              return (
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => run(item)}
                  style={[styles.item, on && { backgroundColor: colors.surfaceHover }]} testID={`palette-item-${item.id}`}>
                  <Text style={[styles.itemText, { color: colors.text }]} numberOfLines={1}>{item.label}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{keys ?? KIND_LABELS[item.kind]}</Text>
                </TouchableOpacity>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', paddingTop: SPACING.xl },
  panel: { width: '90%', maxWidth: 520, maxHeight: '70%', borderWidth: 1, padding: SPACING.md },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
  item: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SPACING.sm, paddingHorizontal: SPACING.xs },
  itemText: { ...TYPOGRAPHY.body, flexShrink: 1, marginRight: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  empty: { ...TYPOGRAPHY.meta, padding: SPACING.md },
});

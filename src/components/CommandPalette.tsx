import React, { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useCommandPaletteOpen } from '../navigation/commandPaletteOpen';
import { PALETTE_ITEMS, runPaletteItem } from '../navigation/shortcutActions';
import { rankPaletteItems, type PaletteItem } from '../navigation/commandPalette';

/** Keyboard-opened list of app actions and screens. Filters as you type; Enter is not bound, a tap runs the entry. */
export const CommandPalette: React.FC = () => {
  const { colors } = useTheme();
  const open = useCommandPaletteOpen((s) => s.open);
  const setOpen = useCommandPaletteOpen((s) => s.setOpen);
  const [query, setQuery] = useState('');

  const close = () => {
    setQuery('');
    setOpen(false);
  };

  const run = (item: PaletteItem) => {
    close();
    runPaletteItem(item.id);
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={close} testID="command-palette-backdrop">
        <Pressable style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => undefined}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Type a command"
            placeholderTextColor={colors.textMuted}
            autoFocus
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            testID="command-palette-input"
          />
          <FlatList
            data={rankPaletteItems(PALETTE_ITEMS, query)}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={<Text style={[styles.empty, { color: colors.textMuted }]}>No match</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity accessibilityRole="button" onPress={() => run(item)} style={styles.item} testID={`palette-item-${item.id}`}>
                <Text style={[styles.itemText, { color: colors.text }]}>{item.label}</Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>{item.kind === 'screen' ? 'Screen' : 'Action'}</Text>
              </TouchableOpacity>
            )}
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
  itemText: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  empty: { ...TYPOGRAPHY.meta, padding: SPACING.md },
});

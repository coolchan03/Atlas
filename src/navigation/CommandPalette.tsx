import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, type PressableStateCallbackType } from 'react-native';
import { useTheme } from '../theme';
import { keepPress } from '../utils/pressGuard';
import { SPACING, TYPOGRAPHY } from '../constants';
import { A11Y, SIZES } from '../design/tokens';
import { useMotionReduced } from '../design/motion';
import { useCommandPaletteOpen } from './commandPaletteOpen';
import { PALETTE_ITEMS, paletteEntryReady, runPaletteItem, shortcutLabel } from './shortcutActions';
import { useNavigationAvailability } from './navigateGuarded';
import {
  KIND_LABELS, PALETTE_SCOPES, filterByScope, itemEntries, rankPaletteItems, stepSelection,
  type PaletteItem, type PaletteScope,
} from './commandPalette';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { useArtifacts } from '../artifacts/store';
import { useAgentStore } from '../stores/agentStore';
import { useSkills } from '../skills/skillsStore';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { toolOfferedHere } from '../services/tools/shellTool';
import { useAppStore } from '../stores/appStore';
import { listSettings } from '../search/searchIndex';
import { useChatPrefs, useVaultSession, visibleConversations } from '../atlasTools/chatPrefs';

/**
 * Keyboard-opened list of app actions, screens, chats, projects, files, agents, skills, tools, models and settings.
 * Scope chips narrow the list to one kind. Filters as you type; the arrow keys move the highlight, Enter runs it, a
 * click runs any row. Actions show their keyboard shortcut.
 */
type PalettePressState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

export const CommandPalette: React.FC = () => {
  const still = useMotionReduced();
  const { colors } = useTheme();
  const open = useCommandPaletteOpen((s) => s.open);
  const setOpen = useCommandPaletteOpen((s) => s.setOpen);
  const navRevision = useNavigationAvailability();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [scope, setScope] = useState<PaletteScope>('all');
  const conversations = useChatStore((s) => s.conversations);
  const hideLocked = useChatPrefs((s) => s.hideLockedChats);
  const vaultOpen = useVaultSession((s) => s.open);
  const projects = useProjectStore((s) => s.projects);
  const artifacts = useArtifacts((s) => s.artifacts);
  const agents = useAgentStore((s) => s.agents);
  const skills = useSkills((s) => s.skills);
  const downloadedModels = useAppStore((s) => s.downloadedModels);
  const settingsEntries = useMemo(() => listSettings(), []);
  const rows = useMemo(() => {
    if (!open) return [];
    const showExtras = query.trim().length > 0 || scope !== 'all';
    const paletteItems = PALETTE_ITEMS.filter((item) => paletteEntryReady(item.id, navRevision));
    // Chats and the rest are found only by typing (or by picking their scope), so the opening list stays the commands.
    const items = showExtras
      ? [...paletteItems, ...itemEntries({
          chats: visibleConversations(conversations, hideLocked, vaultOpen), projects, artifacts, agents,
          skills: skills.map((s) => ({ name: s.name })),
          tools: AVAILABLE_TOOLS.filter((t) => !t.hidden && toolOfferedHere(t)).map((t) => ({ id: t.id, displayName: t.displayName })),
          models: downloadedModels.map((m) => ({ id: m.id, name: m.name || m.id })),
          settings: settingsEntries,
        })]
      : paletteItems;
    return rankPaletteItems(filterByScope(items, scope), query, 30);
  }, [open, query, scope, navRevision, conversations, hideLocked, vaultOpen, projects, artifacts, agents, skills, downloadedModels, settingsEntries]);

  const close = () => {
    setQuery('');
    setSelected(0);
    setScope('all');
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

  const pickScope = (next: PaletteScope) => {
    setScope(next);
    setSelected(0);
  };

  return (
    <Modal visible={open} transparent animationType={still ? 'none' : 'fade'} onRequestClose={close}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={close} testID="command-palette-backdrop">
        <Pressable style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress}>
          <TextInput
            value={query}
            onChangeText={(q) => { setQuery(q); setSelected(0); }}
            onKeyPress={(e) => onKey(e.nativeEvent.key)}
            onSubmitEditing={() => run(rows[selected])}
            accessibilityLabel="Type a command, or the name of a chat, project, file, agent, skill, tool, model or setting"
            placeholder="Type a command or a name"
            placeholderTextColor={colors.textMuted}
            autoFocus
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            testID="command-palette-input"
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scopes} keyboardShouldPersistTaps="handled" testID="command-palette-scopes">
            {PALETTE_SCOPES.map((option) => {
              const on = scope === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  testID={`palette-scope-${option.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${option.label}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => pickScope(option.id)}
                  style={[styles.scope, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.background }]}
                >
                  <Text style={[styles.scopeText, { color: on ? colors.surface : colors.textSecondary }]}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <FlatList
            data={rows}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[styles.empty, { color: colors.textMuted }]}>No match</Text>}
            renderItem={({ item, index }) => {
              const keys = shortcutLabel(item.id);
              const on = index === selected;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => run(item)} focusable
                  style={({ pressed, hovered, focused }: PalettePressState) => [
                    styles.item,
                    { borderColor: focused ? colors.borderFocus : 'transparent' },
                    (on || pressed || hovered) && { backgroundColor: colors.surfaceHover },
                  ]} testID={`palette-item-${item.id}`}>
                  <Text style={[styles.itemText, { color: colors.text }]} numberOfLines={1}>{item.label}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{keys ?? KIND_LABELS[item.kind]}</Text>
                </Pressable>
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
  scopes: { gap: SPACING.xs, paddingBottom: SPACING.sm },
  scope: { borderWidth: 1, borderRadius: 999, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  scopeText: { ...TYPOGRAPHY.meta },
  item: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SPACING.sm, paddingHorizontal: SPACING.sm, minHeight: SIZES.pointerTarget, borderWidth: A11Y.focusRingWidth, borderRadius: 4 },
  itemText: { ...TYPOGRAPHY.body, flexShrink: 1, marginRight: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  empty: { ...TYPOGRAPHY.meta, padding: SPACING.md },
});

import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { keepPress } from '../utils/pressGuard';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useMotionReduced } from '../design/motion';
import { useShortcutsListOpen } from './commandPaletteOpen';
import { SCREEN_SHORTCUTS, SHORTCUT_LABELS, SHORTCUTS, describeCombo } from './keyboardShortcuts';
import { useNavigationAvailability, menuScreenReady } from './navigateGuarded';

const shown = (screen: string) => screen === 'Anywhere' || menuScreenReady(screen);

/** Every keyboard shortcut in one list, opened with Ctrl+/. Closes on Esc, a tap outside, or Close. */
export const ShortcutsList: React.FC = () => {
  const { colors } = useTheme();
  const still = useMotionReduced();
  useNavigationAvailability();
  const open = useShortcutsListOpen((s) => s.open);
  const close = () => useShortcutsListOpen.getState().setOpen(false);
  const global = Object.entries(SHORTCUTS).filter(([, action]) => action !== 'openDatabase' || menuScreenReady('Database'));
  const screens = SCREEN_SHORTCUTS.filter((s) => shown(s.screen));
  const Row = ({ combo, label }: { combo: string; label: string }) => (
    <View style={styles.row} testID={`shortcut-${combo}`}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <Text style={[styles.keys, { color: colors.textMuted, borderColor: colors.border }]}>{describeCombo(combo)}</Text>
    </View>
  );
  return (
    <Modal visible={open} transparent animationType={still ? 'none' : 'fade'} onRequestClose={close}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={close} testID="shortcuts-backdrop">
        <Pressable style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress} testID="shortcuts-list">
          <Text style={[styles.title, { color: colors.text }]}>Keyboard shortcuts</Text>
          <ScrollView>
            <Text style={[styles.heading, { color: colors.textMuted }]}>Anywhere in the app</Text>
            {global.map(([combo, action]) => <Row key={combo} combo={combo} label={SHORTCUT_LABELS[action]} />)}
            {['Chat', 'Database', 'Anywhere'].map((screen) => {
              const rows = screens.filter((s) => s.screen === screen);
              if (!rows.length) return null;
              return (
                <View key={screen}>
                  <Text style={[styles.heading, { color: colors.textMuted }]}>{screen === 'Anywhere' ? 'Lists and windows' : `In ${screen}`}</Text>
                  {rows.map((r) => <Row key={`${screen}-${r.combo}`} combo={r.combo} label={r.label} />)}
                </View>
              );
            })}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" onPress={close} style={styles.close} testID="shortcuts-close">
            <Text style={{ color: colors.primary }}>Close</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', paddingTop: SPACING.xl },
  panel: { width: '90%', maxWidth: 560, maxHeight: '80%', borderWidth: 1, padding: SPACING.md },
  title: { ...TYPOGRAPHY.h3, marginBottom: SPACING.sm },
  heading: { ...TYPOGRAPHY.meta, marginTop: SPACING.md, marginBottom: SPACING.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SPACING.xs },
  label: { ...TYPOGRAPHY.body, flex: 1 },
  keys: { ...TYPOGRAPHY.meta, borderWidth: 1, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  close: { alignSelf: 'flex-end', paddingTop: SPACING.md },
});

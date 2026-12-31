/**
 * Saved layouts for the Windows app (View > Layout > Manage layouts): apply a built-in or saved layout, save the current one
 * under a name, delete one, and choose whether the app reopens the tabs from last time. A layout keeps pane sizes and what is
 * shown, never tabs.
 */
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useMotionReduced } from '../design/motion';
import { keepPress } from '../utils/pressGuard';
import { useLayoutsSheetOpen } from '../navigation/commandPaletteOpen';
import { useDesktopLayout } from './desktopLayout';
import { BUILT_IN_WINDOW_LAYOUTS } from './savedLayouts';
import { LAYOUT_NAME_MAX } from '../workspace/windowLayout';

function LayoutRow({ label, own, onApply }: { label: string; own?: boolean; onApply: (name: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Use the ${label} layout`} style={styles.pick}
        onPress={() => onApply(label)} testID={`layout-apply-${label}`}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      </TouchableOpacity>
      {own ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete the ${label} layout`} hitSlop={6}
          onPress={() => useDesktopLayout.getState().deleteLayout(label)} testID={`layout-delete-${label}`}>
          <Icon name="trash-2" size={SIZES.icon.sm} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export const LayoutsSheet: React.FC = () => {
  const { colors } = useTheme();
  const still = useMotionReduced();
  const open = useLayoutsSheetOpen((s) => s.open);
  const layouts = useDesktopLayout((s) => s.layouts);
  const restore = useDesktopLayout((s) => s.restoreSession);
  const dock = useDesktopLayout((s) => s.inspectorDock);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const close = () => { setError(''); useLayoutsSheetOpen.getState().setOpen(false); };
  const apply = (n: string) => { useDesktopLayout.getState().applyLayout(n); close(); };
  const save = () => {
    try {
      useDesktopLayout.getState().saveLayout(name);
      setName('');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That layout could not be saved.');
    }
  };
  return (
    <Modal visible={open} transparent animationType={still ? 'none' : 'fade'} onRequestClose={close}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={close}>
        <Pressable style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress} testID="layouts-sheet">
          <Text style={[styles.title, { color: colors.text }]}>Layouts</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={[styles.heading, { color: colors.textMuted }]}>Built in</Text>
            {BUILT_IN_WINDOW_LAYOUTS.map((l) => <LayoutRow key={l.name} label={l.name} onApply={apply} />)}
            {layouts.length ? <Text style={[styles.heading, { color: colors.textMuted }]}>Yours</Text> : null}
            {layouts.map((l) => <LayoutRow key={l.name} label={l.name} own onApply={apply} />)}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" onPress={() => { useDesktopLayout.getState().resetWorkspaceLayout(); close(); }}
            style={styles.reset} testID="layout-reset">
            <Text style={{ color: colors.primary }}>Reset workspace layout</Text>
          </TouchableOpacity>
          <Text style={[styles.heading, { color: colors.textMuted }]}>Save the current layout</Text>
          <View style={styles.row}>
            <TextInput value={name} onChangeText={setName} onSubmitEditing={save} maxLength={LAYOUT_NAME_MAX} placeholder="Layout name"
              placeholderTextColor={colors.textMuted} accessibilityLabel="Layout name" testID="layout-name"
              style={[styles.input, styles.fill, { color: colors.text, borderColor: colors.border }]} />
            <TouchableOpacity accessibilityRole="button" onPress={save} testID="layout-save" style={styles.action}>
              <Text style={{ color: colors.primary }}>Save</Text>
            </TouchableOpacity>
          </View>
          {error ? <Text style={[styles.meta, { color: colors.error }]} testID="layout-error">{error}</Text> : null}
          <Text style={[styles.heading, { color: colors.textMuted }]}>Inspector side</Text>
          <View style={styles.row}>
            {(['left', 'right'] as const).map((side) => (
              <TouchableOpacity key={side} accessibilityRole="button" accessibilityLabel={`Dock the inspector on the ${side}`}
                accessibilityState={{ selected: dock === side }} onPress={() => useDesktopLayout.getState().setInspectorDock(side)}
                testID={`layout-dock-${side}`} style={[styles.dockBtn, { borderColor: dock === side ? colors.primary : colors.border }]}>
                <Text style={[styles.label, { color: dock === side ? colors.primary : colors.text }]}>{side === 'left' ? 'Left' : 'Right'}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={[styles.row, styles.restore]}>
            <Text style={[styles.label, styles.fill, { color: colors.text }]}>Reopen my tabs when Atlantis starts</Text>
            <Switch value={restore} onValueChange={(on) => useDesktopLayout.getState().setRestoreSession(on)} accessibilityLabel="Reopen my tabs when Atlantis starts" testID="layout-restore" />
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={close} style={styles.close} testID="layouts-close">
            <Text style={{ color: colors.primary }}>Close</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', paddingTop: SPACING.xl },
  panel: { width: '90%', maxWidth: 440, maxHeight: '80%', borderWidth: 1, padding: SPACING.md },
  title: { ...TYPOGRAPHY.h3, marginBottom: SPACING.sm },
  heading: { ...TYPOGRAPHY.meta, marginTop: SPACING.md, marginBottom: SPACING.xs },
  reset: { minHeight: SIZES.pointerTarget, justifyContent: 'center', marginTop: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  fill: { flex: 1 },
  pick: { flex: 1, minHeight: SIZES.pointerTarget, justifyContent: 'center' },
  label: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta, marginTop: SPACING.xs },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  action: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  dockBtn: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.pointerTarget, justifyContent: 'center' },
  restore: { marginTop: SPACING.md },
  close: { alignSelf: 'flex-end', paddingTop: SPACING.md },
});

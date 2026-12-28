/** A short list of actions in a dialog: a row's More menu, or the kinds of new file. Same on touch and pointer. */
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import { keepPress } from '../../utils/pressGuard';

export interface MenuItem { id: string; label: string; icon: string; danger?: boolean; onPress: () => void }

export function MenuSheet({ visible, title, items, onClose }: { visible: boolean; title: string; items: MenuItem[]; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.scrim, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close menu">
        <Pressable style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress}>
          <Text style={[styles.title, { color: colors.textSecondary }]} numberOfLines={1} accessibilityRole="header">{title}</Text>
          {items.map((item) => (
            <TouchableOpacity key={item.id} testID={`menu-${item.id}`} accessibilityRole="menuitem" accessibilityLabel={item.label}
              onPress={() => { onClose(); item.onPress(); }} style={styles.item}>
              <Icon name={item.icon} size={SIZES.icon.sm} color={item.danger ? colors.error : colors.text} />
              <Text style={[styles.label, { color: item.danger ? colors.error : colors.text }]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', padding: SPACING.lg },
  card: { borderRadius: RADII.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: SPACING.sm, maxWidth: 360, width: '100%', alignSelf: 'center' },
  title: { ...TYPOGRAPHY.label, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.lg, minHeight: SIZES.touchTarget },
  label: { ...TYPOGRAPHY.body },
});

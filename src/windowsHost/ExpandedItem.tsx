/** An expanded widget or artifact over the Windows workspace (spec part 11). Esc, Close or a click outside puts it away. */
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useMotionReduced } from '../design/motion';
import { keepPress } from '../utils/pressGuard';
import { presentItem, useWorkspacePresentation } from './workspacePresentation';
import { PresentedContent } from './PresentedContent';

export const ExpandedItem: React.FC = () => {
  const { colors } = useTheme();
  const still = useMotionReduced();
  const item = useWorkspacePresentation((s) => s.expanded);
  const close = () => useWorkspacePresentation.getState().setExpanded(null);
  if (!item) return null;
  return (
    <Modal visible transparent animationType={still ? 'none' : 'fade'} onRequestClose={close}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={close} testID="expanded-backdrop">
        <Pressable style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress} testID="expanded-item">
          <View style={[styles.header, { borderColor: colors.border, minHeight: SIZES.tabStrip }]}>
            <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>{item.title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Dock beside the chat" hitSlop={6} testID="expanded-dock"
              onPress={() => { presentItem(item, 'docked'); close(); }}>
              <Icon name="sidebar" size={SIZES.icon.sm} color={colors.textMuted} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={6} onPress={close} testID="expanded-close">
              <Icon name="x" size={SIZES.icon.sm} color={colors.textMuted} />
            </Pressable>
          </View>
          <PresentedContent item={item} />
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, padding: SPACING.xl },
  panel: { flex: 1, borderWidth: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.md, borderBottomWidth: 1 },
  title: { ...TYPOGRAPHY.body, flex: 1 },
});

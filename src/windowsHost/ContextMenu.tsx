import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

export interface MenuItem {
  label: string;
  onPress: () => void;
  /** Shown in the danger colour, such as Delete. */
  danger?: boolean;
}

interface Props {
  items: MenuItem[] | (() => MenuItem[]);
  children: React.ReactNode;
  testID?: string;
}

const MENU_WIDTH = 200;
const ITEM_HEIGHT = 36;

/** Keeps the menu inside the window: it opens left or up from the pointer near the right or bottom edge. */
export function menuPosition(at: { x: number; y: number }, count: number, win: { width: number; height: number }): { left: number; top: number } {
  const h = count * ITEM_HEIGHT + SPACING.sm;
  return { left: Math.max(0, Math.min(at.x, win.width - MENU_WIDTH - 4)), top: Math.max(0, Math.min(at.y, win.height - h - 4)) };
}

/**
 * Right-click menu for the Windows app and the web. Wraps its children; a right-click on them opens the menu at the pointer
 * instead of the browser's own menu. On Android a long press already has its own menus, so nothing changes there.
 */
export const ContextMenu: React.FC<Props> = ({ items, children, testID }) => {
  const { colors } = useTheme();
  const win = useWindowDimensions();
  const ref = useRef<View>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const list = at ? (typeof items === 'function' ? items() : items) : [];

  useEffect(() => {
    // On the web the ref is the page element; on Android it is a native view without addEventListener.
    const node = ref.current as unknown as { addEventListener?: Function; removeEventListener?: Function } | null;
    if (!node?.addEventListener) return undefined;
    const open = (e: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number }) => {
      e.preventDefault();
      e.stopPropagation();
      setAt({ x: e.clientX, y: e.clientY });
    };
    node.addEventListener('contextmenu', open);
    return () => node.removeEventListener?.('contextmenu', open);
  }, []);

  return (
    <View ref={ref} testID={testID}>
      {children}
      <Modal transparent visible={!!at} onRequestClose={() => setAt(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setAt(null)} testID="context-menu-backdrop" />
        {at ? (
          <View style={[styles.menu, menuPosition(at, list.length, win), { backgroundColor: colors.surface, borderColor: colors.border }]} testID="context-menu">
            {list.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="menuitem"
                onPress={() => { setAt(null); item.onPress(); }}
                style={styles.item}
              >
                <Text style={[styles.text, { color: item.danger ? colors.error : colors.text }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  menu: { position: 'absolute', width: MENU_WIDTH, borderWidth: 1, borderRadius: 6, paddingVertical: SPACING.xs },
  item: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  text: { ...TYPOGRAPHY.body },
});

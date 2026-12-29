import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableStateCallbackType } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { A11Y, SIZES } from '../design/tokens';
import { useMotionReduced } from '../design/motion';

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

type MenuPressState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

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
 * Items are focusable buttons with a visible focus ring; Esc or a click outside closes the menu.
 */
export const ContextMenu: React.FC<Props> = ({ items, children, testID }) => {
  const { colors } = useTheme();
  const still = useMotionReduced();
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
      <Modal transparent visible={!!at} animationType={still ? 'none' : 'fade'} onRequestClose={() => setAt(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setAt(null)} testID="context-menu-backdrop" />
        {at ? (
          <View accessibilityRole="menu" style={[styles.menu, menuPosition(at, list.length, win), { backgroundColor: colors.surface, borderColor: colors.border }]} testID="context-menu">
            {list.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="menuitem"
                accessibilityLabel={item.label}
                focusable
                onPress={() => { setAt(null); item.onPress(); }}
                style={({ pressed, hovered, focused }: MenuPressState) => [
                  styles.item,
                  { borderColor: focused ? colors.borderFocus : 'transparent' },
                  (pressed || hovered) && { backgroundColor: colors.surfaceHover },
                ]}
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

// 8-point rhythm: the menu's vertical padding is 8 px; each item keeps the 32 px minimum pointer height with 8 px
// horizontal padding (dense-menu exception noted in docs/DESKTOP_PHONE_VISUAL_RULES.md).
const styles = StyleSheet.create({
  menu: { position: 'absolute', width: MENU_WIDTH, borderWidth: 1, borderRadius: 8, paddingVertical: SPACING.sm },
  item: {
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, minHeight: SIZES.pointerTarget, justifyContent: 'center',
    marginHorizontal: SPACING.xs, borderRadius: 4, borderWidth: A11Y.focusRingWidth,
  },
  text: { ...TYPOGRAPHY.body },
});

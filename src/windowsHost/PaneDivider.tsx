import React, { useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';

interface Props {
  /** The width when the drag starts. */
  width: number;
  /** Called with the new width as the divider moves. */
  onResize: (width: number) => void;
  /** Double-click (or double-tap) puts the width back. */
  onReset?: () => void;
  testID?: string;
}

/**
 * A thin vertical bar between two panes in the Windows app. Dragging it changes the width of the pane on its left.
 * The pointer shows the resize cursor over it.
 */
export const PaneDivider: React.FC<Props> = ({ width, onResize, onReset, testID = 'pane-divider' }) => {
  const { colors } = useTheme();
  const start = useRef(width);
  const lastTap = useRef(0);
  const live = useRef({ width, onResize, onReset });
  live.current = { width, onResize, onReset };
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      start.current = live.current.width;
      const now = Date.now();
      if (now - lastTap.current < 350) live.current.onReset?.();
      lastTap.current = now;
    },
    onPanResponderMove: (_e, g) => live.current.onResize(start.current + g.dx),
  })).current;
  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="Drag to resize the chat list"
      testID={testID}
      style={[styles.bar, { backgroundColor: colors.border }, styles.cursor]}
    />
  );
};

const styles = StyleSheet.create({
  bar: { width: 4 },
  // react-native-web passes cursor through to the page; native platforms ignore it.
  cursor: { cursor: 'col-resize' } as object,
});

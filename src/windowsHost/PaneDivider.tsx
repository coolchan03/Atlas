import React, { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { A11Y, SIZES } from '../design/tokens';
import { stepPaneWidth } from '../design/platformMetrics';

interface Props {
  /** The width when the drag starts. */
  width: number;
  /** Called with the new width as the divider moves. */
  onResize: (width: number) => void;
  /** Double-click (or double-tap, or Home) puts the width back. */
  onReset?: () => void;
  /** The pane being resized sits to the right, so dragging left widens it. */
  invert?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

type DomDivider = { addEventListener?: (type: string, cb: (e: any) => void) => void; removeEventListener?: (type: string, cb: (e: any) => void) => void };

/**
 * A thin vertical bar between two panes in the Windows app. Dragging it changes the width of the pane on its left, or on its right with invert.
 * The pointer shows the resize cursor over it. It is reachable by keyboard: Tab focuses it, the arrow keys resize by 16 px, Home resets,
 * and screen readers get increment and decrement actions.
 */
export const PaneDivider: React.FC<Props> = ({ width, onResize, onReset, invert = false, accessibilityLabel = 'Drag to resize the chat list', testID = 'pane-divider' }) => {
  const { colors } = useTheme();
  const start = useRef(width);
  const lastTap = useRef(0);
  const node = useRef<View>(null);
  const [focused, setFocused] = useState(false);
  const live = useRef({ width, onResize, onReset, invert });
  live.current = { width, onResize, onReset, invert };
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      start.current = live.current.width;
      const now = Date.now();
      if (now - lastTap.current < 350) live.current.onReset?.();
      lastTap.current = now;
    },
    onPanResponderMove: (_e, g) => live.current.onResize(start.current + (live.current.invert ? -g.dx : g.dx)),
  })).current;

  useEffect(() => {
    // On the web the ref is the page element; native platforms use the accessibility actions and do not expose addEventListener here.
    const el = node.current as unknown as DomDivider | null;
    if (!el?.addEventListener) return undefined;
    const onKey = (e: { key: string; preventDefault?: () => void }) => {
      const { width: w, onResize: resize, onReset: reset, invert: inv } = live.current;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault?.();
        resize(stepPaneWidth(w, e.key === 'ArrowRight' ? 1 : -1, inv));
      } else if (e.key === 'Home') {
        e.preventDefault?.();
        reset?.();
      }
    };
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    el.addEventListener('keydown', onKey);
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    return () => {
      el.removeEventListener?.('keydown', onKey);
      el.removeEventListener?.('focus', onFocus);
      el.removeEventListener?.('blur', onBlur);
    };
  }, []);

  return (
    <View
      ref={node}
      {...responder.panHandlers}
      focusable
      tabIndex={0}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Use the arrow keys to resize. Press Home to reset."
      accessibilityValue={{ now: Math.round(width), min: 0, text: `${Math.round(width)} pixels` }}
      accessibilityActions={[{ name: 'increment', label: 'Wider' }, { name: 'decrement', label: 'Narrower' }]}
      onAccessibilityAction={(e) => {
        const action = e.nativeEvent.actionName;
        // Increment always makes the resized pane wider; decrement makes it narrower.
        if (action === 'increment') live.current.onResize(stepPaneWidth(live.current.width, live.current.invert ? -1 : 1, live.current.invert));
        else if (action === 'decrement') live.current.onResize(stepPaneWidth(live.current.width, live.current.invert ? 1 : -1, live.current.invert));
      }}
      testID={testID}
      style={[
        styles.bar,
        { backgroundColor: focused ? colors.borderFocus : colors.border },
        focused && { width: A11Y.focusRingWidth + 2 },
        styles.cursor,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  bar: { width: SIZES.dividerHit / 2 },
  // react-native-web passes cursor through to the page; native platforms ignore it.
  cursor: { cursor: 'col-resize' } as object,
});

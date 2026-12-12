import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';

/**
 * Holds content in one column. Every screen fills the window, the way a phone in landscape does.
 * A screen with its own tablet layout (panes, side rail, two columns) lays itself out inside that space.
 */
export const ReadableColumn: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({ children, style }) => (
  <View style={[styles.fill, style]}>{children}</View>
);

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, width: '100%' },
});

/** The content style for one route. Screens fill the window on every size; no route is capped or framed. */
export function readableContentStyle(): ViewStyle {
  return {};
}

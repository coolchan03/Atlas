import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useLayoutClass } from '../hooks/useLayoutClass';

/** Widest a reading column gets on a wide screen. Text stays a comfortable line length instead of stretching edge to edge. */
export const READABLE_COLUMN_WIDTH = 760;

/** Holds content in one column. On expanded screens the column is capped and centred; on phones it fills the width. */
export const ReadableColumn: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({ children, style }) => {
  const { layoutClass } = useLayoutClass();
  const capped = layoutClass === 'expanded' ? styles.capped : null;
  return <View style={[styles.fill, capped, style]}>{children}</View>;
};

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%' },
  capped: { maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center' },
});

/** Stack screens that already lay out for wide windows (their own panes or side documents). The stack must not cap them. */
export const SELF_LAYOUT_ROUTES: ReadonlySet<string> = new Set(['Chat', 'Tools', 'DailyBrief', 'OfflineLibrary', 'ModelSettings', 'AgentEdit']);

/** The stack's content style for one route: capped and centred on expanded windows, unless the route lays itself out. */
export function readableContentStyle(routeName: string, layoutClass: 'compact' | 'medium' | 'expanded'): ViewStyle {
  if (layoutClass !== 'expanded' || SELF_LAYOUT_ROUTES.has(routeName)) return {};
  return { maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center', width: '100%' };
}

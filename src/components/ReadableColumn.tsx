import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useLayoutClass } from '../hooks/useLayoutClass';

/** Widest a reading column gets on a wide screen. Text stays a comfortable line length instead of stretching edge to edge. */
/** The widest a reading column gets on a wide window. Reading text stays this width; setup and list screens use more of the window. */
export const READABLE_COLUMN_WIDTH = 1040;

/** Holds content in one column. On expanded screens the column is capped and centred; on phones it fills the width. */
export const ReadableColumn: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({ children, style }) => {
  const { layoutClass } = useLayoutClass();
  const capped = layoutClass === 'expanded' ? styles.capped : null;
  return <View style={[styles.fill, capped, style]}>{children}</View>;
};

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, width: '100%' },
  capped: { maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center' },
});

/** Stack screens that already lay out for wide windows (their own panes, side rail, or side documents). The stack must not cap them. 'Main' is the tab shell. */
export const SELF_LAYOUT_ROUTES: ReadonlySet<string> = new Set(['Main', 'Chat', 'Tools', 'DailyBrief', 'OfflineLibrary', 'ModelSettings', 'AgentEdit']);

/** Bottom-bar pages that already lay out for wide windows. The tab navigator must not cap them. */
export const SELF_LAYOUT_TABS: ReadonlySet<string> = new Set(['HomeTab', 'ChatsTab', 'ProjectsTab', 'SettingsTab', 'BriefTab']);

/** The content style for one route: capped and centred on expanded windows, unless the route lays itself out. */
export function readableContentStyle(routeName: string, layoutClass: 'compact' | 'medium' | 'expanded', selfLayout: ReadonlySet<string> = SELF_LAYOUT_ROUTES): ViewStyle {
  if (layoutClass !== 'expanded' || selfLayout.has(routeName)) return {};
  return { maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center', width: '100%' };
}

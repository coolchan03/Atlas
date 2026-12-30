/**
 * Two panes on a wide window (tablet, desktop, unfolded phone): each scrolls on its own, with a hairline between them.
 * On a narrow one, a single column holding the same things. It measures its own box, so it also works inside a pane, and
 * the panes stay mounted when the width changes, so nothing typed is lost on a turn or a fold.
 */
import React, { createContext, useContext, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '../theme';
import { SPACING } from '../constants';

/** The narrowest box that holds a side pane and a readable main pane. */
export const SPLIT_AT = 760;

/** True inside a SplitView that is showing its panes side by side, for a side pane that lists things differently then. */
const SideBySide = createContext(false);
export const useSideBySide = (): boolean => useContext(SideBySide);

interface Props {
  /** The smaller pane: a list, navigation or a form. It sits at the left on a wide window. */
  side: React.ReactNode;
  children: React.ReactNode;
  sideWidth?: number;
  /** On a narrow window the side pane comes above the main one, unless this puts it below. */
  sideLast?: boolean;
  testID?: string;
}

export const SplitView: React.FC<Props> = ({ side, children, sideWidth = 320, sideLast, testID }) => {
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const [box, setBox] = useState<number | null>(null);
  const wide = (box ?? window.width) >= SPLIT_AT;
  const measure = (e: LayoutChangeEvent) => { const w = e.nativeEvent.layout.width; if (w > 0) setBox(w); };
  const pane = (key: 'side' | 'main', content: React.ReactNode) => (
    <ScrollView key={key} testID={testID ? `${testID}-${key}` : undefined} scrollEnabled={wide} nestedScrollEnabled keyboardShouldPersistTaps="handled"
      style={!wide ? styles.stacked : key === 'main' ? styles.main : [styles.side, { width: sideWidth, borderRightColor: colors.border }]}
      contentContainerStyle={styles.content}>
      {content}
    </ScrollView>
  );
  const panes = [pane('side', side), pane('main', children)];
  return (
    <SideBySide.Provider value={wide}>
    <ScrollView testID={testID} style={styles.fill} scrollEnabled={!wide} onLayout={measure} keyboardShouldPersistTaps="handled"
      contentContainerStyle={wide ? styles.row : undefined}>
      {!wide && sideLast ? [panes[1], panes[0]] : panes}
    </ScrollView>
    </SideBySide.Provider>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  stacked: { flexGrow: 0, flexShrink: 0 },
  side: { flexGrow: 0, borderRightWidth: 1 },
  main: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.sm },
});

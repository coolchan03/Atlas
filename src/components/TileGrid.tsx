import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Lays a screen's cards out in two columns on wide windows and as one stack on phones. The cards keep their order: each one goes
 * into whichever column is shorter at that point, so a tall card does not leave a gap beside it and neither column runs far
 * past the other. The first pass alternates the columns while every card's height is measured; the second pass uses the heights.
 * Each card keeps its own look; only its place changes.
 */
export const TileGrid: React.FC<{ wide: boolean; children: React.ReactNode }> = ({ wide, children }) => {
  const items = React.Children.toArray(children);
  const [heights, setHeights] = useState<number[]>([]);
  const measured = useCallback((index: number, height: number) => {
    setHeights((previous) => {
      if (Math.abs((previous[index] ?? -10) - height) < 2) return previous;
      const next = previous.slice();
      next[index] = height;
      return next;
    });
  }, []);
  if (!wide) return <View>{items}</View>;

  const known = items.every((_, i) => heights[i] !== undefined);
  const side: number[] = [];
  const totals = [0, 0];
  items.forEach((_, i) => {
    const column = known ? (totals[0] <= totals[1] ? 0 : 1) : i % 2;
    side[i] = column;
    totals[column] += heights[i] ?? 0;
  });
  return (
    <View style={styles.row}>
      {[0, 1].map((column) => (
        <View key={column} style={styles.column}>
          {items.map((child, i) => side[i] === column && (
            <View key={i} style={styles.tile} onLayout={(e) => measured(i, e.nativeEvent.layout.height)}>{child}</View>
          ))}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1, flexBasis: 0 },
  tile: { paddingHorizontal: 6, paddingVertical: 4 },
});

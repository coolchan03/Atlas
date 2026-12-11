import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Lays a screen's cards out in two columns on wide windows and as one stack on phones. Cards are paired into rows that stretch
 * to the taller card, so the two columns stay even. Each card keeps its own look; only its place changes.
 */
export const TileGrid: React.FC<{ wide: boolean; children: React.ReactNode }> = ({ wide, children }) => {
  const items = React.Children.toArray(children);
  if (!wide) return <View>{items}</View>;
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View>
      {rows.map((row, index) => (
        <View key={index} style={styles.row}>
          {row.map((child, column) => <View key={column} style={styles.tile}>{child}</View>)}
          {row.length === 1 ? <View style={styles.tile} /> : null}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  tile: { flex: 1, flexBasis: 0, paddingHorizontal: 6, paddingVertical: 4 },
});

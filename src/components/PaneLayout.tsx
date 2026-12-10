import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { planPanes, type PaneCount } from '../layout/panePlanner';
import { useTheme } from '../theme';

interface Props {
  /** How many panes the screen would like. The plan drops panes when the window is too small. */
  panes: PaneCount;
  children: React.ReactNode;
}

/**
 * Shows up to `panes` children side by side on wide windows and stacked on tall ones. The sizing comes from
 * planPanes, so no screen computes its own split. Children beyond the planned count are not rendered.
 */
export const PaneLayout: React.FC<Props> = ({ panes, children }) => {
  const { width, height } = useWindowDimensions();
  const { colors } = useTheme();
  const plan = planPanes(width, height, panes);
  const items = React.Children.toArray(children).slice(0, plan.count);

  return (
    <View style={plan.axis === 'row' ? styles.row : styles.column} testID="pane-layout">
      {items.map((child, i) => (
        <View
          key={i}
          testID={`pane-${i}`}
          style={[
            plan.axis === 'row' ? { width: plan.sizes[i] } : { height: plan.sizes[i] },
            i > 0 && { borderColor: colors.border, [plan.axis === 'row' ? 'borderLeftWidth' : 'borderTopWidth']: StyleSheet.hairlineWidth },
          ]}
        >
          {child}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  column: { flex: 1, flexDirection: 'column' },
});

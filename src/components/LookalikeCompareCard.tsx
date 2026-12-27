import React from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING , FONT_SIZE } from '../constants';
import { isFungusName, MUSHROOM_WARNING, PLANT_WARNING } from '../utils/forageSafety';

export interface Lookalike {
  name: string;
  /** What tells it apart from the identified item. */
  difference: string;
}

interface Props {
  identifiedName: string;
  identifiedPhotoUri?: string;
  lookalikes: Lookalike[];
}

/** The line every comparison ends with. Never a safe-to-eat verdict. */
export const EXPERT_LINE = 'Check these differences in person. A person with expertise must confirm any identification before you act on it.';

/** Side-by-side card: the photographed item on the left, offline look-alikes on the right. */
export const LookalikeCompareCard: React.FC<Props> = ({ identifiedName, lookalikes }) => {
  const styles = useThemedStyles(createStyles);
  const fungus = isFungusName(identifiedName) || lookalikes.some((l) => isFungusName(l.name));
  return (
    <View style={styles.card} testID="lookalike-compare">
      <View style={styles.columns}>
        <View style={styles.column}>
          <Text style={styles.heading}>Your photo</Text>
          <Text style={styles.name}>{identifiedName}</Text>
        </View>
        <View style={styles.column}>
          <Text style={styles.heading}>Look-alikes</Text>
          {lookalikes.map((l) => (
            <View key={l.name} style={styles.lookalike}>
              <Text style={styles.name}>{l.name}</Text>
              <Text style={styles.meta}>{l.difference}</Text>
            </View>
          ))}
        </View>
      </View>
      <Text style={styles.warning} testID="lookalike-warning">{fungus ? MUSHROOM_WARNING : PLANT_WARNING}</Text>
      <Text style={styles.meta}>{EXPERT_LINE}</Text>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { backgroundColor: colors.surface, padding: SPACING.lg, borderRadius: 8, margin: SPACING.lg },
  columns: { flexDirection: 'row' as const, gap: SPACING.md },
  column: { flex: 1 },
  heading: { fontSize: FONT_SIZE.small, color: colors.textSecondary, marginBottom: SPACING.xs },
  name: { fontSize: FONT_SIZE.body, color: colors.text },
  meta: { fontSize: FONT_SIZE.small, color: colors.textSecondary, marginTop: SPACING.xs },
  lookalike: { marginBottom: SPACING.md },
  warning: { fontSize: FONT_SIZE.compact, color: colors.text, marginTop: SPACING.md },
});

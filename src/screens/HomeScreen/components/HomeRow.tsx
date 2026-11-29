import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../../theme';
import { AnimatedPressable } from '../../../components/AnimatedPressable';

/** One tappable row of a Home card: an icon, a title, a line of detail and a chevron. */
export const HomeRow: React.FC<{ icon: string; title: string; meta: string; onPress: () => void; testID: string; onLongPress?: () => void }> = ({ icon, title, meta, onPress, testID, onLongPress }) => {
  const { colors } = useTheme();
  return (
    <AnimatedPressable style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} onPress={onPress} hapticType="selection" testID={testID} onLongPress={onLongPress}>
      <Icon name={icon} size={18} color={colors.primary} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{meta}</Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.textMuted} />
    </AnimatedPressable>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1 },
  text: { flex: 1 },
  title: { fontSize: 15 },
  meta: { fontSize: 12, marginTop: 2 },
});

/** One choice in the Connect menu. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';

export const ConnectRow: React.FC<{ icon: string; label: string; testID: string; onPress: () => void }> = ({ icon, label, testID, onPress }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} testID={testID} accessibilityRole="button" accessibilityLabel={label} style={[styles.row, { borderColor: colors.border }]}>
      <Icon name={icon} size={16} color={colors.primary} />
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md, minHeight: 48 },
  label: { ...TYPOGRAPHY.body, flexShrink: 1 },
});

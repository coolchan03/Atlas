/** Floating round button for starting something new, placed at the bottom right like a chat app's compose button. */
import React from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING } from '../design/tokens';

interface Props {
  onPress: () => void;
  /** What the button does, for screen readers. */
  label: string;
  testID?: string;
  icon?: string;
  /** Placement override, such as clearing the composer in Chat. */
  style?: StyleProp<ViewStyle>;
}

export const FloatingAddButton: React.FC<Props> = ({ onPress, label, testID, icon = 'plus', style }) => {
  const { colors, shadows } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.button, { backgroundColor: colors.primary }, shadows.medium, style]}
    >
      <Icon name={icon} size={SIZES.icon.lg} color={colors.background} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: { position: 'absolute', right: SPACING.lg + SPACING.xs, bottom: SPACING.lg + SPACING.xs, width: 56, height: 56, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, borderRadius: 28, alignItems: 'center', justifyContent: 'center', zIndex: 5 },
});

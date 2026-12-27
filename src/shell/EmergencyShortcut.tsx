/**
 * The Atlas emergency shortcut: one tap to the offline emergency agent (Off-Grid Mode, Offline Library, first aid).
 * Every shell carries it: the phone top bar, the tablet rail, the desktop sidebar and the More and Agents pages.
 * It works offline because it only opens a local screen. Hidden when the screen is not openable on this build.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { openEmergency } from './destinations';
import { useNavigationAvailability, menuScreenReady } from '../navigation/navigateGuarded';

export const EmergencyShortcut: React.FC<{ variant?: 'icon' | 'row'; onPress?: () => void }> = ({ variant = 'icon', onPress = openEmergency }) => {
  const { colors } = useTheme();
  useNavigationAvailability();
  if (!menuScreenReady('Emergency')) return null;
  return (
    <TouchableOpacity
      testID="emergency-shortcut"
      accessibilityRole="button"
      accessibilityLabel="Emergency: open Atlas"
      accessibilityHint="Opens the offline emergency agent"
      onPress={onPress}
      hitSlop={8}
      style={[variant === 'row' ? styles.row : styles.icon, { borderColor: colors.error }]}
    >
      <Icon name="life-buoy" size={SIZES.icon.md} color={colors.error} />
      {variant === 'row' ? <Text style={[styles.label, { color: colors.error }]}>Emergency</Text> : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  icon: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderWidth: 1, borderRadius: 10 },
  label: { ...TYPOGRAPHY.label },
});

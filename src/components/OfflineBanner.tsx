import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { startNetworkWatch, useNetworkStatus } from '../services/networkStatus';

/**
 * A banner shown while the device has no network connection. It says what still works (models on the phone) and what
 * waits for a connection (web tools and remote models), then clears itself when the connection returns.
 */
export function OfflineBanner() {
  const { colors } = useTheme();
  const offline = useNetworkStatus((s) => s.offline);
  useEffect(() => startNetworkWatch(), []);
  if (!offline) return null;
  return (
    <View style={[styles.row, { borderColor: colors.warning, backgroundColor: colors.surface }]} testID="offline-banner" accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="wifi-off" size={16} color={colors.warning} />
      <Text style={[styles.text, { color: colors.text }]}>No internet connection. Web tools and remote models will not work. Models on this phone still work.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 10, padding: SPACING.md, marginVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall, flex: 1 },
});

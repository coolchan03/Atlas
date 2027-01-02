import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useNetworkStatus } from '../services/networkStatus';
import { useOfflineSendQueue } from '../services/chat/offlineSendQueue';
import { OfflineBanner } from './OfflineBanner';

/**
 * A short note about messages saved to send later. The queue is used when no model is chosen yet; each message sends
 * from its chat once a model is chosen. When the device is offline the note says so; otherwise it says saved to send later.
 */
export function OfflineQueueNotice() {
  const { colors } = useTheme();
  const offline = useNetworkStatus((s) => s.offline);
  const count = useOfflineSendQueue((s) => s.items.length);
  if (count === 0) return null;
  const messages = `${count} queued message${count === 1 ? '' : 's'}`;
  const message = offline
    ? `Saved offline. ${messages} will send when you choose a model.`
    : `Saved to send later. ${messages} will send when you choose a model.`;
  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="offline-queue-notice" accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="clock" size={16} color={colors.textSecondary} />
      <Text style={[styles.text, { color: colors.text }]}>{message}</Text>
    </View>
  );
}

/**
 * The app-wide status strip, mounted once above navigation. It shows the offline banner and any queued-message note in
 * normal layout, so it never covers a header or blocks touches. It handles the top safe area only while visible and is
 * absent from the lock and startup screens, which return before the navigator mounts.
 */
export function AppOfflineStatus() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const offline = useNetworkStatus((s) => s.offline);
  const queued = useOfflineSendQueue((s) => s.items.length > 0);
  const visible = offline || queued;
  return (
    <View
      testID={visible ? 'app-offline-status' : undefined}
      style={visible ? [styles.host, { paddingTop: insets.top, backgroundColor: colors.background }] : undefined}
    >
      <OfflineBanner />
      <OfflineQueueNotice />
    </View>
  );
}

/**
 * Mounts the status strip and tells screens inside navigation that the strip already fills the top safe area.
 * Without this, a screen's own top SafeAreaView would add the status bar height a second time while the strip shows.
 */
export function AppOfflineStatusProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const offline = useNetworkStatus((s) => s.offline);
  const queued = useOfflineSendQueue((s) => s.items.length > 0);
  const visible = offline || queued;
  const screenInsets = useMemo(() => (visible ? { ...insets, top: 0 } : insets), [visible, insets]);
  return (
    <>
      <AppOfflineStatus />
      <SafeAreaInsetsContext.Provider value={screenInsets}>{children}</SafeAreaInsetsContext.Provider>
    </>
  );
}

const styles = StyleSheet.create({
  host: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 10, padding: SPACING.md, marginVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall, flex: 1 },
});

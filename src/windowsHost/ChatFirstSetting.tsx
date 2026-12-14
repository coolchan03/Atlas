/** Appearance, Windows app only: whether a wide window opens on a chat with the chat list as the one navigation. */
import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { currentTarget } from '../platform/featureSupport';
import { useDesktopLayout } from './desktopLayout';

export function ChatFirstSetting() {
  const { colors } = useTheme();
  const on = useDesktopLayout((s) => s.chatFirst);
  const set = useDesktopLayout((s) => s.setChatFirst);
  if (currentTarget() !== 'windows') return null;
  return (
    <View style={styles.wrap} testID="chat-first-setting">
      <View style={styles.row}>
        <Text style={[styles.label, { color: colors.text }]}>Chat first (Windows)</Text>
        <Switch value={on} onValueChange={set} accessibilityLabel="Chat first" testID="chat-first-switch" />
      </View>
      <Text style={[styles.note, { color: colors.textMuted }]}>
        A wide window opens on a chat. The chat list on the left holds the Tools and the other pages, in place of the tab rail.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.xs, marginTop: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
});

/** Appearance, Windows app only: whether the app opens on a new chat instead of Home or the tabs from last time. */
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
        <Text style={[styles.label, { color: colors.text }]}>Open on a new chat (Windows)</Text>
        <Switch value={on} onValueChange={set} accessibilityLabel="Open on a new chat" testID="chat-first-switch" />
      </View>
      <Text style={[styles.note, { color: colors.textMuted }]}>
        Atlantis starts on a new chat instead of Home. Your tools, documents and models stay one click away in the sidebar.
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

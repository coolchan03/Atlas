import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppSheet } from './AppSheet';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { usePrivacyLogStore } from '../stores/privacyLogStore';
import { privacyLogFor } from '../services/privacyLog';

/** Lists, per message, what left the phone for a remote model in this chat. Reads the privacy log store. */
export function PrivacyLogSheet({ visible, onClose, conversationId }: { visible: boolean; onClose: () => void; conversationId: string }) {
  const { colors } = useTheme();
  const allEntries = usePrivacyLogStore((s) => s.entries);
  const entries = useMemo(() => privacyLogFor(conversationId, allEntries), [allEntries, conversationId]);
  return (
    <AppSheet visible={visible} title="Privacy log" onClose={onClose} enableDynamicSizing>
      <ScrollView testID="privacy-log-list" contentContainerStyle={styles.list}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Replies from this phone never leave it. Each message sent to a remote model is listed here, with where it went and how much it carried. The text is not stored here.
        </Text>
        {entries.length === 0 && (
          <Text style={[styles.empty, { color: colors.textMuted }]}>Nothing has left this phone in this chat.</Text>
        )}
        {entries.map((e) => (
          <View key={e.id} testID="privacy-log-entry" style={[styles.entry, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text style={[styles.title, { color: colors.text }]}>Sent to {e.serverName} ({e.destination})</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {new Date(e.sentAt).toLocaleString()} · model {e.modelId || 'unknown'}
            </Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {e.messageCount} messages, {e.characterCount} characters, {e.imageCount} images
            </Text>
          </View>
        ))}
      </ScrollView>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, gap: SPACING.md },
  note: { ...TYPOGRAPHY.bodySmall },
  empty: { ...TYPOGRAPHY.bodySmall, textAlign: 'center', paddingVertical: SPACING.xl },
  entry: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
});

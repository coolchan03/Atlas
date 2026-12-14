/**
 * On an empty chat in the Windows app's chat-first layout: four small things to try, a different set each day, each
 * showing another part of Atlas. A click puts the words in the message box to edit or send; nothing is sent by itself.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useChatStore } from '../stores';
import { useNavigation } from '@react-navigation/native';
import { useChatFirstDesktop } from './chatFirstLayout';
import { asksForDay } from './chatFirst';

const DAY_MS = 24 * 60 * 60 * 1000;

export function TryAsks() {
  const { colors } = useTheme();
  const chatFirst = useChatFirstDesktop();
  const activeId = useChatStore((s) => s.activeConversationId);
  const nav = useNavigation<any>();
  if (!chatFirst) return null;
  const asks = asksForDay(Math.floor(Date.now() / DAY_MS));
  const fill = (ask: string) => {
    nav.navigate('Chat', activeId ? { conversationId: activeId, starter: ask } : { starter: ask });
  };
  return (
    <View style={styles.wrap} testID="try-asks">
      <Text style={[styles.label, { color: colors.textMuted }]}>Try</Text>
      <View style={styles.row}>
        {asks.map((a) => (
          <TouchableOpacity key={a.label} accessibilityRole="button" accessibilityHint={a.ask} onPress={() => fill(a.ask)} style={[styles.chip, { borderColor: colors.border }]} testID={`try-ask-${a.label}`}>
            <Text style={[styles.text, { color: colors.textSecondary }]}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.lg },
  label: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
});

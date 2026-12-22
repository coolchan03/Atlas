/** The three ways to talk to Shelly: Chat, Agent mode and Coding. One calm card puts the start of every task in one place. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../design/tokens';
import { agentModeSummary } from '../../assistant/agentModeCopy';
import { codingModeSummary } from '../../coding/codingModeCopy';

interface Props {
  onChat: () => void;
  onAgent: () => void;
  onCoding: () => void;
}

export const ChatModeCard: React.FC<Props> = ({ onChat, onAgent, onCoding }) => {
  const { colors, shape } = useTheme();
  const rows = [
    { id: 'chat', testID: 'new-chat-button', icon: 'message-circle', title: 'Chat', hint: 'Ask, write and plan with Shelly.', onPress: onChat },
    { id: 'agent', testID: 'home-agent-mode', icon: 'cpu', title: 'Agent mode', hint: agentModeSummary(), onPress: onAgent },
    { id: 'coding', testID: 'home-coding-mode', icon: 'code', title: 'Coding', hint: codingModeSummary(), onPress: onCoding },
  ];
  return (
    <View testID="home-modes" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}>
      <Text style={[styles.heading, { color: colors.textSecondary }]}>Start a chat</Text>
      {rows.map((row, i) => (
        <Pressable
          key={row.id}
          testID={row.testID}
          onPress={row.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${row.title}. ${row.hint}`}
          style={({ pressed, focused }: any) => [
            styles.row,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
            (pressed || focused) && { backgroundColor: colors.surfaceHover },
          ]}
        >
          <Icon name={row.icon} size={SIZES.icon.md} color={colors.primary} />
          <View style={styles.text}>
            <Text style={[styles.title, { color: colors.text }]}>{row.title}</Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]} numberOfLines={2}>{row.hint}</Text>
          </View>
          <Icon name="chevron-right" size={SIZES.icon.sm} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, marginBottom: SPACING.md, overflow: 'hidden' },
  heading: { ...TYPOGRAPHY.label, textTransform: 'uppercase', paddingHorizontal: SPACING.md, paddingTop: SPACING.sm, paddingBottom: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.md, paddingVertical: SPACING.md, minHeight: SIZES.touchTarget },
  text: { flex: 1 },
  title: { ...TYPOGRAPHY.body },
  hint: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
});

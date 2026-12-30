/**
 * Chips above the composer when the person types "/": tap one to fill in the name of a skill or a tool. Shows nothing otherwise.
 * Skills and tools use the same slash command. A small icon shows which one it is: "zap" for a skill, "tool" for a tool.
 * Offers every skill the chat can use (installed, plus its agent's and project kind's curated or bundled pack skills),
 * the same list the skill tools load from.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useSkills } from '../../skills/skillsStore';
import { useChatStore } from '../../stores/chatStore';
import { chatSkills } from '../../skills/agentSkills';
import { slashSuggestions, slashTools } from '../../services/tools/slashCommands';
import { commandSuggestions } from '../../chats/chatCommands';

export const SkillSuggestions: React.FC<{ message: string; onPick: (text: string) => void; conversationId?: string | null; note?: string }> = ({ message, onPick, conversationId, note }) => {
  const { colors } = useTheme();
  useSkills((st) => st.skills); // re-render when a skill is added or switched
  const chat = useChatStore((st) => (conversationId ? st.conversations.find((c) => c.id === conversationId) : undefined));
  const matches = slashSuggestions(message, chatSkills(chat), { tools: slashTools() });
  const commands = commandSuggestions(message).filter((c) => !matches.some((item) => item.name === c.name));
  if (note) return <Text style={[styles.note, { color: colors.textSecondary }]} testID="command-note">{note}</Text>;
  if (matches.length === 0 && commands.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} testID="skill-suggestions" keyboardShouldPersistTaps="handled">
      {matches.map((item) => (
        <TouchableOpacity
          key={`${item.kind}-${item.name}`}
          onPress={() => onPick(`/${item.name} `)}
          accessibilityRole="button"
          accessibilityLabel={`Use ${item.kind} ${item.name}`}
          testID={`${item.kind}-suggestion-${item.name}`}
          style={[styles.chip, { borderColor: colors.border }]}
        >
          <Icon name={item.icon} size={14} color={colors.textSecondary} />
          <Text style={[styles.text, { color: colors.text }]}>{`/${item.name}`}</Text>
        </TouchableOpacity>
      ))}
      {commands.map((c) => (
        <TouchableOpacity key={c.name} onPress={() => onPick(`/${c.name} `)} accessibilityRole="button" accessibilityLabel={`${c.hint}, command ${c.name}`} testID={`command-suggestion-${c.name}`} style={[styles.chip, { borderColor: colors.border }]}>
          <Icon name="command" size={14} color={colors.textSecondary} />
          <Text style={[styles.text, { color: colors.text }]}>{`/${c.name}`}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs, gap: SPACING.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.meta },
  note: { ...TYPOGRAPHY.meta, paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs },
});

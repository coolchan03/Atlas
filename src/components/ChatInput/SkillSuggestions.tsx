/**
 * Chips above the composer when the person types "/": tap one to fill in the skill's name. Shows nothing otherwise.
 * Offers every skill the chat can use (installed, and its agent's and project kind's), the same list the skill tools load from.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useSkills } from '../../skills/skillsStore';
import { useChatStore } from '../../stores/chatStore';
import { chatSkills } from '../../skills/agentSkills';
import { skillSuggestions } from '../../skills/selectSkills';

export const SkillSuggestions: React.FC<{ message: string; onPick: (text: string) => void; conversationId?: string | null }> = ({ message, onPick, conversationId }) => {
  const { colors } = useTheme();
  useSkills((st) => st.skills); // re-render when a skill is added or switched
  const chat = useChatStore((st) => (conversationId ? st.conversations.find((c) => c.id === conversationId) : undefined));
  const matches = skillSuggestions(message, chatSkills(chat));
  if (matches.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} testID="skill-suggestions" keyboardShouldPersistTaps="handled">
      {matches.map((s) => (
        <TouchableOpacity key={s.name} onPress={() => onPick(`/${s.name} `)} accessibilityRole="button" accessibilityLabel={`Use skill ${s.name}`} testID={`skill-suggestion-${s.name}`} style={[styles.chip, { borderColor: colors.border }]}>
          <Text style={[styles.text, { color: colors.text }]}>{`/${s.name}`}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs, gap: SPACING.sm },
  chip: { borderWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.meta },
});

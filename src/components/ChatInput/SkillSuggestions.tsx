import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useChatStore } from '../../stores/chatStore';
import { skillsFor } from '../../skills/agentSkills';
import { useSkills } from '../../skills/skillsStore';
import { fillSkill, skillQuery, suggestSkills } from '../../skills/suggest';

/** When the message starts with "/", every skill that can be called is listed above the box; tapping one fills it in. */
export function SkillSuggestions({ message, conversationId, onPick }: { message: string; conversationId?: string | null; onPick: (text: string) => void }) {
  const { colors } = useTheme();
  useSkills((s) => s.skills); // the list follows the skills the person adds, removes or switches
  if (skillQuery(message) === null) return null; // not on a skill name (no slash, or the name is already followed by the request)
  const conversation = conversationId ? useChatStore.getState().conversations.find((c) => c.id === conversationId) : undefined;
  const list = suggestSkills(message, skillsFor(conversation?.agentId, conversation?.projectId));
  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="skill-suggestions">
      {list.length === 0 ? (
        <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="skill-suggestions-none">No skill matches. Add one under Settings, then Skills.</Text>
      ) : (
        <ScrollView keyboardShouldPersistTaps="always" nestedScrollEnabled>
          {list.map((s) => (
            <TouchableOpacity key={s.name} onPress={() => onPick(fillSkill(s.name))} style={styles.row} accessibilityRole="button" accessibilityLabel={`Use the ${s.name} skill`} testID={`skill-suggestion-${s.name}`}>
              <Text style={{ color: colors.primary, ...TYPOGRAPHY.body }}>/{s.name}</Text>
              <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.meta }} numberOfLines={1}>{s.description}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { maxHeight: 220, borderWidth: 1, borderRadius: 10, marginHorizontal: SPACING.md, marginBottom: SPACING.sm, padding: SPACING.sm },
  row: { paddingVertical: SPACING.sm },
});

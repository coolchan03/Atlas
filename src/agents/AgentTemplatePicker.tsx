/** Template picker shown on the New agent screen. Tapping one fills the form; Save still saves. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { AGENT_TEMPLATES, type AgentTemplate } from './agentTemplates';

export const AgentTemplatePicker: React.FC<{ onPick: (template: AgentTemplate) => void }> = ({ onPick }) => {
  const { colors, shape } = useTheme();
  return (
    <View testID="agent-templates" style={styles.wrap}>
      <Text style={[styles.label, { color: colors.text }]}>Start from a template</Text>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>Fills the name, instructions, skills and tools. You can change everything before you save.</Text>
      <View style={styles.list}>
        {AGENT_TEMPLATES.map((template) => (
          <Pressable
            key={template.id}
            testID={`agent-template-${template.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Use the ${template.name} template`}
            onPress={() => onPick(template)}
            style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]}
          >
            <View style={styles.head}>
              <Icon name={template.icon} size={SIZES.icon.sm} color={colors.primary} />
              <Text style={[styles.name, { color: colors.text }]}>{template.name}</Text>
            </View>
            <Text style={[styles.desc, { color: colors.textSecondary }]}>{template.description}</Text>
            <Text style={[styles.skills, { color: colors.textMuted }]}>{`Skills: ${template.skills.join(', ')}`}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.lg },
  label: { ...TYPOGRAPHY.label, marginBottom: SPACING.xs },
  hint: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.sm },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  card: { borderWidth: 1, padding: SPACING.md, minHeight: SIZES.touchTarget, width: '100%' },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body, fontWeight: '400' },
  desc: { ...TYPOGRAPHY.bodySmall, marginTop: 2 },
  skills: { ...TYPOGRAPHY.bodySmall, marginTop: SPACING.xs },
});

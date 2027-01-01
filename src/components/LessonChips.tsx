import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { lessonTextFor } from '../learning/lessonSources';

/** The lessons a reply was written with, as tappable chips. Tapping one shows the lesson text it came from. */
export const LessonChips: React.FC<{ names: string[] }> = ({ names }) => {
  const { colors } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  if (!names.length) return null;
  return (
    <View testID="reply-lessons" style={styles.wrap}>
      <Text style={[styles.label, { color: colors.textMuted }]}>Lessons used</Text>
      <View style={styles.row}>
        {names.map((name) => (
          <TouchableOpacity key={name} testID={`lesson-chip-${name}`} accessibilityRole="button" onPress={() => setOpen(open === name ? null : name)}
            style={[styles.chip, { borderColor: open === name ? colors.primary : colors.border, backgroundColor: colors.surface }]} accessibilityLabel={name}>
            <Text style={[styles.text, { color: colors.textSecondary }]}>{name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {open !== null && (
        <Text testID="lesson-detail" style={[styles.detail, { color: colors.text }]}>
          {lessonTextFor(open) || 'No lesson text is saved for this yet.'}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.xs, gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
  detail: { ...TYPOGRAPHY.bodySmall },
});

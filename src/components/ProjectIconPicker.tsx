/** Pick the icon shown for a project or folder; leaving none keeps the first letter or folder icon. */
import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY } from '../design/tokens';
import { PROJECT_ICON_OPTIONS } from '../projects/projectIcons';
import { pickProjectImage } from '../projects/pickProjectImage';
import { Button } from './Button';

interface Props {
  value?: string;
  onChange: (iconName: string) => void;
  image?: string;
  onImageChange?: (image: string) => void;
}

export const ProjectIconPicker: React.FC<Props> = ({ value, onChange, image, onImageChange }) => {
  const { colors } = useTheme();
  const [error, setError] = useState('');
  const choose = async () => {
    const picked = await pickProjectImage().catch(() => ({ error: 'That picture could not be opened.', image: undefined }));
    setError(picked.error ?? '');
    if (picked.image) onImageChange?.(picked.image);
  };
  return (
    <View testID="project-icon-picker">
      <Text style={[styles.label, { color: colors.text }]}>Icon</Text>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>
        Pick an icon for this folder or project. Leave it empty to keep the first letter or default folder icon.
      </Text>
      <View style={styles.grid}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="No icon"
          accessibilityState={{ selected: !value }}
          testID="project-icon-option-none"
          onPress={() => onChange('')}
          style={[styles.option, { borderColor: !value ? colors.primary : colors.border, backgroundColor: colors.surface }]}
        >
          <Icon name="x" size={SIZES.icon.sm} color={!value ? colors.primary : colors.textMuted} />
          <Text style={[styles.optionText, { color: !value ? colors.primary : colors.textSecondary }]}>None</Text>
        </TouchableOpacity>
        {PROJECT_ICON_OPTIONS.map((option) => {
          const selected = value === option.id;
          return (
            <TouchableOpacity
              key={option.id}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              testID={`project-icon-option-${option.id}`}
              onPress={() => onChange(option.id)}
              style={[styles.option, { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.surface }]}
            >
              <Icon name={option.id} size={SIZES.icon.sm} color={selected ? colors.primary : colors.textSecondary} />
              <Text style={[styles.optionText, { color: selected ? colors.primary : colors.textSecondary }]} numberOfLines={1}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {onImageChange ? (
        <View style={styles.imageRow}>
          {image ? <Image source={{ uri: image }} style={[styles.preview, { borderColor: colors.border }]} accessibilityLabel="Project image preview" testID="project-image-preview" /> : null}
          <Button title={image ? 'Change image' : 'Choose logo or image'} size="small" variant="outline" onPress={() => { void choose(); }} testID="project-image-choose" />
          {image ? <Button title="Remove image" size="small" variant="ghost" onPress={() => onImageChange('')} testID="project-image-remove" /> : null}
        </View>
      ) : null}
      {error ? <Text style={[styles.hint, { color: colors.error }]} testID="project-image-error">{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  label: { ...TYPOGRAPHY.label, marginBottom: SPACING.sm, marginTop: SPACING.lg, textTransform: 'uppercase' },
  hint: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  option: {
    minHeight: SIZES.touchTarget, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs,
    borderWidth: 1, borderRadius: 18, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs,
  },
  optionText: { ...TYPOGRAPHY.meta },
  imageRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.sm },
  preview: { width: 48, height: 48, borderWidth: 1, borderRadius: 8 },
});

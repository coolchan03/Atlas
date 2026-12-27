/** Large, accessible selectable card used for guides, lessons, actions and answer choices. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

interface Props {
  title: string;
  detail?: string;
  selected?: boolean;
  disabled?: boolean;
  tone?: 'default' | 'correct' | 'wrong';
  leading?: React.ReactNode;
  icon?: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}

export const VisualNovelChoice: React.FC<Props> = ({
  title, detail, selected = false, disabled = false, tone = 'default', leading, icon, onPress, testID, accessibilityLabel,
}) => {
  const { colors } = useTheme();
  const borderColor = tone === 'correct' ? colors.success : tone === 'wrong' ? colors.error : selected ? colors.primary : colors.border;
  const backgroundColor = selected ? colors.surfaceHover : colors.surface;
  return (
    <TouchableOpacity
      style={[styles.card, { borderColor, backgroundColor }, disabled && !selected && tone === 'default' && styles.dim]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (detail ? `${title}. ${detail}` : title)}
      accessibilityState={{ selected, disabled }}
      testID={testID}
    >
      {leading}
      {!!icon && (
        <View style={styles.iconWrap}>
          <Icon name={icon} size={18} color={selected ? colors.primary : colors.textSecondary} />
        </View>
      )}
      <View style={styles.textWrap}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {!!detail && <Text style={[styles.detail, { color: colors.textSecondary }]}>{detail}</Text>}
      </View>
      {tone === 'correct' && <Icon name="check-circle" size={18} color={colors.success} />}
      {tone === 'wrong' && <Icon name="x-circle" size={18} color={colors.error} />}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm,
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
  },
  iconWrap: { width: 24, alignItems: 'center' },
  textWrap: { flex: 1, gap: 2 },
  dim: { opacity: 0.65 },
  title: { ...TYPOGRAPHY.body },
  detail: { ...TYPOGRAPHY.bodySmall },
});

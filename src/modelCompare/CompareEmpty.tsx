/** Empty state for manual model comparison when fewer than two local text models are installed. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

export const CompareEmpty: React.FC<{ modelCount: number; onOpenModels?: () => void }> = ({ modelCount, onOpenModels }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="model-compare-empty">
      <Icon name="cpu" size={28} color={colors.textSecondary} />
      <Text style={[styles.title, { color: colors.text }]}>Two local models are needed</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Download or import at least two text models in the Models hub. Then come back here to compare them side by side.
        {modelCount === 1 ? ' One local text model is installed now.' : ' No local text models are installed now.'}
      </Text>
      {onOpenModels ? (
        <TouchableOpacity style={[styles.btn, { borderColor: colors.primary }]} onPress={onOpenModels} accessibilityRole="button" accessibilityLabel="Open Models" testID="compare-open-models">
          <Text style={[styles.btnText, { color: colors.primary }]}>Open Models</Text>
        </TouchableOpacity>
      ) : (
        <Text style={[styles.hint, { color: colors.textMuted }]}>Open the Models hub from the main menu to add models.</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  body: { ...TYPOGRAPHY.body },
  hint: { ...TYPOGRAPHY.bodySmall },
  btn: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  btnText: { ...TYPOGRAPHY.body, fontWeight: '400' },
});

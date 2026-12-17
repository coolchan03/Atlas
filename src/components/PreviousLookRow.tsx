/**
 * Shown on Appearance after the upgrade moved this install to the Atlantis look: one tap puts back the look and bottom bar
 * the person had before. The previous look stays saved, so they can switch again later.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { useAppStore } from '../stores';
import { RADII } from '../design/tokens';
import { previousLookSettings } from '../theme/atlantisUpgrade';

export const PreviousLookRow: React.FC = () => {
  const { colors } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const back = previousLookSettings(settings);
  if (!back) return null;
  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="previous-look">
      <Text style={[styles.text, { color: colors.textSecondary }]}>
        Atlantis is now the look for everyone. Your earlier look and bottom bar are saved here if you want them back.
      </Text>
      <Button title="Use my earlier look" variant="secondary" testID="previous-look-restore" onPress={() => updateSettings(back)} />
    </View>
  );
};

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: RADII.md, padding: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.md },
  text: { ...TYPOGRAPHY.bodySmall },
});

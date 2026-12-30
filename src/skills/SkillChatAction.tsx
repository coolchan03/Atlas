/** Starts a chat that uses this skill. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { startChatWith } from '../connect/startChat';
import { useNearbyNavigation } from '../connect/navigationContexts';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';

export const SkillChatAction: React.FC<{ name: string; testID: string }> = ({ name, testID }) => {
  const navigation = useNearbyNavigation();
  const { colors } = useTheme();
  if (!navigation) return null;
  return (
    <TouchableOpacity style={styles.row} testID={testID} accessibilityRole="button" onPress={() => startChatWith(navigation, { starter: `/${name} `, tools: ['activate_skill'] })}>
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.primary }]}>Use in a chat</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({ row: { paddingVertical: SPACING.sm } });

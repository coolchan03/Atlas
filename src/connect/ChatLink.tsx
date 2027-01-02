/** "Use in a chat": starts a chat with words in the box and the named tools on. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { startChatWith } from './startChat';
import { useNearbyNavigation } from './navigationContexts';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';

export const ChatLink: React.FC<{ starter: string; tools: string[]; testID: string; label: string }> = ({ starter, tools, testID, label }) => {
  const navigation = useNearbyNavigation();
  const { colors } = useTheme();
  if (!navigation) return null;
  return (
    <TouchableOpacity style={styles.row} testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={() => startChatWith(navigation, { starter, tools })}>
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.primary }]}>Use in a chat</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({ row: { paddingVertical: SPACING.sm, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' } });

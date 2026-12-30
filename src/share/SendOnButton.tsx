/** Sends a result on to the rest of the app: a team, a round table, a chat, an email draft, a project or the journal. */
import React, { useContext } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';

export const SendOnButton: React.FC<{ text: string; testID?: string }> = ({ text, testID = 'send-on' }) => {
  const navigation = useContext(NavigationContext) as { navigate: (name: string, params: object) => void } | undefined;
  const { colors } = useTheme();
  if (!navigation || !text?.trim()) return null;
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel="Use this elsewhere" onPress={() => navigation.navigate('Share', { text })}
      style={styles.row}>
      <Icon name="share-2" size={14} color={colors.primary} />
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.primary }]}>Use this elsewhere</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm } });

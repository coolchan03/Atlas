/**
 * Legacy deep link for the old Model manager screen. The Models hub Installed tab is now the one
 * place for installed models, so this route forwards there and keeps old links and saved tools working.
 */
import React, { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';

export const ModelManagerScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  useEffect(() => {
    const params = { tab: 'installed' };
    if (typeof navigation.replace === 'function') navigation.replace('ModelHub', params);
    else navigation.navigate('ModelHub', params);
  }, [navigation]);
  return (
    <View style={styles.fill} testID="model-manager-redirect">
      <ScreenHeader title="Models" onBack={navigation.canGoBack?.() ? () => navigation.goBack() : undefined} />
      <View style={styles.body}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.text, { color: colors.textSecondary }]}>Opening installed models in the Models hub…</Text>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, gap: SPACING.sm, padding: SPACING.lg },
  text: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, textAlign: 'center' as const },
});

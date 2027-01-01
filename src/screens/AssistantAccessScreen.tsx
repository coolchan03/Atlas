import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { AssistantAccessCard } from '../components/AssistantAccessCard';
import { AppPermissionsCard } from '../components/AppPermissionsCard';
import { useTheme, useThemedStyles } from '../theme';
import { useWideLayout } from '../hooks/useWideLayout';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { NudgesCard } from '../components/NudgesCard';
import { DefaultAssistantCard } from '../assistant/DefaultAssistantCard';
import { ConnectButton } from '../connect/ConnectButton';

export const AssistantAccessScreen: React.FC = () => {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(920);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']} testID="assistant-access-screen">
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" testID="assistant-access-back" onPress={() => navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Shelly settings</Text>
        <View style={styles.backButton} />
        <ConnectButton />
      </View>
      <ScrollView contentContainerStyle={[styles.content, wide.column]}>
        <DefaultAssistantCard onOpenLookUp={() => (navigation as any).navigate('LookUp')} />
        <NudgesCard group="Reminders and tips" />
        <AssistantAccessCard />
        <AppPermissionsCard />
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, minHeight: 60,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface,
  },
  backButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  headerTitle: { ...TYPOGRAPHY.h2, color: colors.text },
  content: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg, paddingBottom: SPACING.xxl },
});

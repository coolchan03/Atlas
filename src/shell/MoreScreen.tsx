/** More (phone): every destination that is not on the bottom bar, Settings, and the emergency shortcut. */
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING } from '../design/tokens';
import { AtlantisWordmark } from '../design/AtlantisMark';
import { DestinationList, type Destination } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';

export const MoreScreen: React.FC = () => {
  const { colors } = useTheme();
  const places: Destination[] = [
    { id: 'home', title: 'Home', description: 'Recent chats, projects and quick starts', icon: 'home', onPress: () => goTab('HomeTab') },
    { id: 'artifacts', title: 'Artifacts', description: 'Documents, code and widgets you made', icon: 'layers', onPress: () => go('Artifacts') },
    { id: 'tasks', title: 'Tasks', description: 'Scheduled and long-running tasks', icon: 'check-square', onPress: () => go('TaskCenter') },
    { id: 'models', title: 'Models', description: 'Download, load and manage models', icon: 'cpu', onPress: () => goTab('ModelsTab') },
    { id: 'knowledge', title: 'Memory and knowledge', description: 'What the assistant remembers and your notes', icon: 'database', onPress: () => go('Knowledge') },
  ];
  const settings: Destination[] = [
    { id: 'settings', title: 'Settings', description: 'Appearance, models, privacy and more', icon: 'settings', onPress: () => goTab('SettingsTab') },
    { id: 'appearance', title: 'Appearance', description: 'Theme, chat look and layout', icon: 'droplet', onPress: () => go('Appearance') },
    { id: 'diagnostics', title: 'Diagnostics', description: 'Check that everything works', icon: 'activity', onPress: () => go('SelfCheck') },
  ];
  const emergency: Destination[] = [
    { id: 'emergency', title: 'Emergency', description: 'Atlas: first aid, survival and offline help', icon: 'alert-triangle', onPress: openEmergency, urgent: true },
  ];
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} testID="more-screen">
        <AtlantisWordmark size={28} />
        <DestinationList items={emergency} />
        <DestinationList heading="Go to" items={places} />
        <DestinationList heading="Settings" items={settings} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.lg },
});

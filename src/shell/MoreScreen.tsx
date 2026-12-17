/** More (phone): every destination that is not on the bottom bar, Settings, and the emergency shortcut. */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING } from '../design/tokens';
import { ShellTopBar } from './ShellTopBar';
import { DestinationList, type Destination } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';

export const MoreScreen: React.FC = () => {
  const { colors } = useTheme();
  const places: Destination[] = [
    { id: 'home', title: 'Home', description: 'Recent chats, projects and quick starts', icon: 'home', onPress: () => goTab('HomeTab') },
    { id: 'artifacts', title: 'Artifacts', description: 'Documents, code and widgets you made', icon: 'layers', onPress: () => go('Artifacts') },
    { id: 'tasks', title: 'Tasks', description: 'Scheduled and long-running tasks', icon: 'check-square', onPress: () => go('TaskCenter') },
    { id: 'tools', title: 'Tools', description: 'Every tool and app, with favorites and pins', icon: 'grid', onPress: () => go('ToolsLibrary') },
    { id: 'models', title: 'Model manager', description: 'Installed models, loading, memory use and downloads', icon: 'cpu', onPress: () => go('ModelManager') },
    { id: 'knowledge', title: 'Memory and knowledge', description: 'What the assistant remembers and your notes', icon: 'database', onPress: () => go('MemoryCenter') },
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
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <ShellTopBar title="More" emergency={false} />
      <ScrollView contentContainerStyle={styles.content} testID="more-screen">
        <DestinationList items={emergency} />
        <DestinationList heading="Go to" items={places} />
        <DestinationList heading="Settings" items={settings} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.lg },
});

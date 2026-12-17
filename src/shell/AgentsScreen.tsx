/**
 * Agents destination: a starting point that the platform layouts build out into the full agent directory (spec part 10).
 * Today it links to the places agents already live, and gives the Atlas emergency agent its own entry.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../design/tokens';
import { DestinationList } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';

export const AgentsScreen: React.FC = () => {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} testID="agents-screen">
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Agents</Text>
        <DestinationList heading="Built in" items={[
          { id: 'atlas', title: 'Atlas', description: 'Offline preparedness, emergencies and survival', icon: 'life-buoy', onPress: openEmergency },
        ]} />
        <DestinationList heading="Yours" items={[
          { id: 'mine', title: 'Your agents', description: 'Agents and helpers you set up', icon: 'users', onPress: () => goTab('ProjectsTab') },
          { id: 'new', title: 'New agent', description: 'Give it a name, a job and the tools it may use', icon: 'plus', onPress: () => go('AgentEdit', {}) },
          { id: 'activity', title: 'Agent activity', description: 'What your agents did and are doing', icon: 'activity', onPress: () => go('AgentActivity') },
        ]} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg },
  title: { ...TYPOGRAPHY.h1, marginBottom: SPACING.lg },
});

/**
 * Agents destination: the agent directory. The Atlas emergency agent has its own entry at the top, then the person's
 * agents, specialists and pals in one scrolling list (tap the circle to choose who answers; tap an agent to change it).
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING } from '../design/tokens';
import { AgentsScreen as AgentList } from '../screens/AgentsScreen';
import { usePhone } from '../phone/usePhone';
import { DestinationList } from './DestinationList';
import { go, openEmergency } from './destinations';

export const AgentsScreen: React.FC = () => {
  const { colors } = useTheme();
  const phone = usePhone();
  const header = (
    <View style={styles.header}>
      <DestinationList heading="Built in" items={[
        { id: 'atlas', title: 'Atlas emergency', description: 'Offline preparedness, first aid and survival, without internet', icon: 'life-buoy', onPress: openEmergency },
        { id: 'activity', title: 'Agent activity', description: 'What your agents did and are doing', icon: 'activity', onPress: () => go('AgentActivity') },
      ]} />
    </View>
  );
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']} testID="agents-screen">
      <AgentList embedded title="Agents" listHeader={header} shortHelp={phone} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { marginBottom: -SPACING.md },
});

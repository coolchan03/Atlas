/**
 * More (phone): every place that is not on the bottom bar, Settings, and the emergency shortcut. The list follows the
 * bar actually shown, so Easy Mode (Home, Chats, More) and a bar the person arranged still reach Projects, Agents and Tools.
 */
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING } from '../design/tokens';
import { AtlantisWordmark } from '../design/AtlantisMark';
import { DestinationList, type Destination } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';
import { PHONE_PLACES, PHONE_SETTINGS, offBar, type PhonePlace } from '../phone/phonePlaces';
import { useBarItems } from '../phone/usePhone';

const toDestination = (p: PhonePlace): Destination => ({
  id: p.id, title: p.title, description: p.description, icon: p.icon,
  onPress: () => (p.tab ? goTab(p.tab) : go(p.screen!)),
});

export const MoreScreen: React.FC = () => {
  const { colors } = useTheme();
  const bar = useBarItems();
  const emergency: Destination[] = [
    { id: 'emergency', title: 'Emergency', description: 'Atlas: first aid, survival and offline help', icon: 'alert-triangle', onPress: openEmergency, urgent: true },
  ];
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} testID="more-screen">
        <AtlantisWordmark size={28} />
        <DestinationList items={emergency} />
        <DestinationList heading="Go to" items={offBar(PHONE_PLACES, bar).map(toDestination)} testID="more-places" />
        <DestinationList heading="Settings" items={offBar(PHONE_SETTINGS, bar).map(toDestination)} testID="more-settings" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.lg },
});

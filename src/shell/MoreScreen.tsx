/**
 * More (phone): every place that is not on the bottom bar, Settings, and the emergency shortcut. The list follows the
 * bar actually shown, so Easy Mode (Home, Chats, More) and a bar the person arranged still reach Projects, Agents and
 * Tools. Blocked or undeclared screens are left out (audit A01); a press is checked again before it opens.
 */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING } from '../design/tokens';
import { ShellTopBar } from './ShellTopBar';
import { DestinationList, type Destination } from './DestinationList';
import { go, goTab, openEmergency } from './destinations';
import { PHONE_PLACES, PHONE_SETTINGS, offBar, type PhonePlace } from '../phone/phonePlaces';
import { useBarItems } from '../phone/usePhone';
import { menuScreenReady, useNavigationAvailability } from '../navigation/navigateGuarded';

const placeScreen = (p: PhonePlace): string => p.tab ?? p.screen ?? 'HomeTab';

const toDestination = (p: PhonePlace): Destination => ({
  id: p.id, title: p.title, description: p.description, icon: p.icon,
  onPress: () => (p.tab ? goTab(p.tab) : go(p.screen!, p.params)),
});

export const MoreScreen: React.FC = () => {
  const { colors } = useTheme();
  const bar = useBarItems();
  useNavigationAvailability();
  const visiblePlaces = (places: PhonePlace[]) => places.filter((p) => menuScreenReady(placeScreen(p)));
  const emergency: Destination[] = [
    { id: 'emergency', title: 'Emergency', description: 'Atlas: first aid, survival and offline help', icon: 'alert-triangle', onPress: openEmergency, urgent: true },
  ];
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <ShellTopBar title="More" emergency={false} />
      <ScrollView contentContainerStyle={styles.content} testID="more-screen">
        {menuScreenReady('Emergency') && <DestinationList items={emergency} />}
        <DestinationList heading="Go to" items={visiblePlaces(offBar(PHONE_PLACES, bar)).map(toDestination)} testID="more-places" />
        <DestinationList heading="Settings" items={visiblePlaces(offBar(PHONE_SETTINGS, bar)).map(toDestination)} testID="more-settings" />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.lg },
});

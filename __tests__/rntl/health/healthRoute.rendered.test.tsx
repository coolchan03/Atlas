/**
 * The Health screen is reached by its route name. Settings opens it with navigate('Health'), so this renders a stack that
 * registers HealthScreen under that name, navigates to it from a host screen, and checks the rows the person sees.
 */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { NavigationContainer, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { HealthScreen } from '../../../src/health/HealthScreen';
import { useBackupReminder } from '../../../src/atlasTools/backupReminder';
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';

const Stack = createNativeStackNavigator();

function HostScreen({ navigation }: { navigation: NavigationProp<ParamListBase> }) {
  return (
    <TouchableOpacity testID="open-health" onPress={() => navigation.navigate('Health')}>
      <Text>Settings</Text>
    </TouchableOpacity>
  );
}

function AppStack() {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Settings" component={HostScreen} />
        <Stack.Screen name="Health" component={HealthScreen} options={{ headerShown: false }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

it('opens the health rows from the Health route and shows a stale backup as a warning', async () => {
  useBackupReminder.setState({ lastBackupAt: Date.now() - 20 * 864e5 });
  useOfflineSendQueue.setState({ items: [] });

  const screen = render(<AppStack />);
  fireEvent.press(screen.getByTestId('open-health'));

  await waitFor(() => expect(screen.getByTestId('health-screen')).toBeTruthy());
  expect(screen.getByTestId('health-backup').props.accessibilityLabel).toBe('Last backup: 20 days ago');
  expect(screen.getByTestId('health-queue').props.accessibilityLabel).toBe('Waiting to send: Nothing waiting');
});

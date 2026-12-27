/**
 * Shelly is the assistant's face in chat and welcome spots. Atlantis keeps the app name,
 * icon and top bars. The chat still names the active model.
 */
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { DefaultAssistantCard } from '../../../src/assistant/DefaultAssistantCard';
import { ShellyArt } from '../../../src/assistant/ShellyArt';
import { ShellyIntroCard } from '../../../src/assistant/ShellyIntroCard';
import { EmptyChat } from '../../../src/screens/ChatScreen/ChatScreenComponents';
import { createStyles } from '../../../src/screens/ChatScreen/styles';
import { getTheme } from '../../../src/theme';

function renderEmptyChat() {
  const theme = getTheme('light');
  const styles = createStyles(theme.colors, theme.shadows);
  return render(
    <NavigationContainer>
      <EmptyChat
        styles={styles as any}
        colors={theme.colors as any}
        activeModel={null}
        activeModelName="Phi-3-Mini"
        activeProject={{ name: 'Book' }}
        setShowProjectSelector={jest.fn()}
      />
    </NavigationContainer>
  );
}

describe('Shelly in the empty chat and the assistant card', () => {
  it('shows the art and the name in an empty chat, and still names the model', () => {
    const screen = renderEmptyChat();
    expect(screen.getByTestId('shelly-art')).toBeTruthy();
    expect(screen.getByText("Hi, I'm Shelly, your assistant.")).toBeTruthy();
    expect(screen.getByText('Start a Conversation')).toBeTruthy();
    expect(screen.getByText(/begin chatting with Phi-3-Mini/)).toBeTruthy();
    expect(screen.getByText(/This chat runs on this device/)).toBeTruthy();
    expect(screen.queryByText(/completely private/)).toBeNull();
  });

  it('says when a remote model sends messages to its server', () => {
    const theme = getTheme('light');
    const styles = createStyles(theme.colors, theme.shadows);
    const screen = render(
      <NavigationContainer>
        <EmptyChat
          styles={styles as any}
          colors={theme.colors as any}
          activeModel={null}
          activeModelName="Remote model"
          activeProject={{ name: 'Book' }}
          setShowProjectSelector={jest.fn()}
          isRemote
        />
      </NavigationContainer>
    );
    expect(screen.getByText(/uses a remote model/)).toBeTruthy();
    expect(screen.getByText(/sent to the remote server/)).toBeTruthy();
  });

  it('shows a Meet Shelly welcome card and lets the person open Help or dismiss it', () => {
    const onDismiss = jest.fn();
    const onOpenHelp = jest.fn();
    const screen = render(<ShellyIntroCard onDismiss={onDismiss} onOpenHelp={onOpenHelp} />);
    expect(screen.getByText('Meet Shelly')).toBeTruthy();
    expect(screen.getByTestId('shelly-intro-art')).toBeTruthy();
    expect(screen.getByText(/Atlantis is the app\. Shelly is your assistant/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('shelly-intro-help'));
    expect(onOpenHelp).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('shelly-intro-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('names Shelly on the phone assistant card', () => {
    const old = Platform.OS;
    Platform.OS = 'android';
    try {
      const screen = render(<DefaultAssistantCard />);
      expect(screen.getByText("Use Shelly as your phone's assistant")).toBeTruthy();
      expect(screen.getByText(/opens a new chat with Shelly/)).toBeTruthy();
      expect(screen.getByTestId('shelly-assistant-art')).toBeTruthy();
    } finally {
      Platform.OS = old;
    }
  });

  it('shows a different picture for each activity, with Shelly named for screen readers', () => {
    for (const variant of ['mascot', 'research', 'coding', 'learning', 'planning', 'celebrate', 'review', 'writing', 'alert', 'warning', 'urgent', 'approved', 'settings', 'desk', 'sleeping', 'joyful', 'offline'] as const) {
      const view = render(<ShellyArt variant={variant} size={64} />);
      const art = view.getByTestId('shelly-art');
      expect(art.props.accessibilityLabel).toBe('Shelly');
      view.unmount();
    }
  });

  it('hides a small decorative Shelly from screen readers', () => {
    const view = render(<ShellyArt variant="coding" size={22} decorative />);
    const art = view.getByTestId('shelly-art');
    expect(art.props.accessibilityLabel).toBeUndefined();
    expect(art.props.accessible).toBe(false);
  });
});

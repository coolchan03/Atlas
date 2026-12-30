/** A chat answer can be sent on: the message menu opens the share screen with it, and the share screen starts the next job in a chat. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { ActionMenuSheet } from '../../../src/components/ChatMessage/components/ActionMenuSheet';
import { ShareDestinations } from '../../../src/share/ShareDestinations';

const mockNavigation = { navigate: jest.fn(), replace: jest.fn() };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation }));

it('takes an answer from the message menu to the share screen and on into reminders', async () => {
  const nothing = () => undefined;
  const menu = render(
    <NavigationContext.Provider value={mockNavigation as never}>
      <ActionMenuSheet visible onClose={nothing} isUser={false} canEdit={false} canRetry={false} canGenerateImage={false} canSpeak={false}
        styles={{}} onCopy={nothing} onEdit={nothing} onRetry={nothing} onGenerateImage={nothing} onSpeak={nothing} displayContent="File the return by 15 April." />
    </NavigationContext.Provider>,
  );
  fireEvent.press(menu.getByTestId('action-more-toggle'));
  fireEvent.press(menu.getByTestId('action-use-elsewhere'));
  expect(mockNavigation.navigate).toHaveBeenCalledWith('Share', { text: 'File the return by 15 April.' });

  const share = render(<ShareDestinations text="File the return by 15 April." />);
  await act(async () => { fireEvent.press(share.getByTestId('share-remind')); });
  const [name, params] = mockNavigation.replace.mock.calls[0];
  expect(name).toBe('Chat');
  expect(params.starter).toContain('File the return by 15 April.');
  expect(params.scopedTools).toEqual(['schedule_task']);
});

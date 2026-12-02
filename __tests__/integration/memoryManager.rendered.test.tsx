import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { MemoryManager } from '../../src/components/MemoryManager';
import { useAboutMe } from '../../src/stores/aboutMeStore';

it('changes real saved memory preferences and edits a remembered fact', () => {
  useAboutMe.setState({ memories: ['Likes tea'], memoryRules: {}, memoryMode: 'all', allowRemoteMemories: false });
  const view = render(<MemoryManager />);
  fireEvent.press(view.getByTestId('memory-mode-relevant'));
  fireEvent.press(view.getByText('Paused'));
  expect(useAboutMe.getState().memoryMode).toBe('relevant');
  expect(useAboutMe.getState().memoryRules['Likes tea']).toBe('paused');
  fireEvent.press(view.getByText('Edit'));
  fireEvent.changeText(view.getByTestId('memory-edit-input'), 'Likes green tea');
  fireEvent.press(view.getByTestId('memory-edit-save'));
  expect(useAboutMe.getState().memories).toEqual(['Likes green tea']);
  expect(useAboutMe.getState().memoryRules).toEqual({ 'Likes green tea': 'paused' });
  fireEvent(view.getByTestId('memory-remote-use'), 'valueChange', true);
  expect(useAboutMe.getState().allowRemoteMemories).toBe(true);
});

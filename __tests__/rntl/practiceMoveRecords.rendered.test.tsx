jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { projectId: 'biz' } }),
}));
jest.mock('../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { PracticeScreen } from '../../src/practice/PracticeScreen';
import { usePractice } from '../../src/practice/practiceStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { newClient } from '../../src/practice/clients';

beforeEach(() => {
  useProjectStore.setState({ projects: [{ id: 'biz', name: 'Northstar', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' }] as never });
});

it('offers to move My Practice clients into the business project and moves them only after a second press', () => {
  usePractice.setState({ clients: [newClient('Lakeside'), newClient('Acme')], business: '', setupDone: [], idealClient: '' });
  const screen = render(<PracticeScreen />);
  expect(screen.getByText('My Practice has 2 clients outside this project.')).toBeTruthy();
  fireEvent.press(screen.getByTestId('practice-move-start'));
  expect(usePractice.getState().clients).toHaveLength(2);
  fireEvent.press(screen.getByTestId('practice-move-confirm'));
  expect(screen.getByTestId('practice-move-done').props.children).toBe('Moved 2 clients into this project.');
  expect(usePractice.getState().clients).toEqual([]);
  expect(useProjectStore.getState().getProject('biz')?.practiceWorkspace?.clients.map((c) => c.name)).toEqual(['Lakeside', 'Acme']);
});

it('shows no offer when My Practice is empty', () => {
  usePractice.setState({ clients: [] });
  const screen = render(<PracticeScreen />);
  expect(screen.queryByTestId('practice-move-offer')).toBeNull();
});

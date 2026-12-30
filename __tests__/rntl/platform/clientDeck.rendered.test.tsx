/** A client's page opens a chat that can really build their slide deck. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { PracticeScreen } from '../../../src/practice/PracticeScreen';
import { usePractice } from '../../../src/practice/practiceStore';
import { newClient } from '../../../src/practice/clients';
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { findChatSkill } from '../../../src/skills/agentSkills';
import { analyzeSkillCapability } from '../../../src/skills/skillCapabilities';
import { createDownloadedModel } from '../../utils/factories';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }), useRoute: () => ({ params: {} }) }));

it('starts a consultant chat about the client, with a deck skill whose scripts run in the app', () => {
  useAppStore.setState({ downloadedModels: [createDownloadedModel({ id: 'm1' })], activeModelId: 'm1' });
  usePractice.getState().add(newClient('Sample Bakery'));
  render(<PracticeScreen />);
  fireEvent.press(screen.getByTestId('practice-tab-clients'));
  fireEvent.press(screen.getByText('Sample Bakery'));
  fireEvent.press(screen.getByTestId('client-deck'));
  const [, params] = mockNavigate.mock.calls[0];
  expect(params.starter).toContain('Sample Bakery');
  const chat = useChatStore.getState().conversations.find((c) => c.id === params.conversationId)!;
  const skill = findChatSkill(chat, 'hire-your-mck')!;
  expect(analyzeSkillCapability(skill)).toMatchObject({ scriptHost: 'app', scripts: ['scripts/check.py', 'scripts/render.py'] });
});

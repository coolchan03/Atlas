import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => undefined }),
}));

describe('PIN gates accessibility', () => {
  beforeEach(() => {
    jest.resetModules();
    installNativeBoundary({ fs: true });
  });

  it('labels the chat PIN controls and exposes disabled and busy states', async () => {
    const rtl = requireRTL();
    const React = require('react');
    jest.doMock('../../../src/stores/encryptedChatStorage', () => ({
      unlockChat: jest.fn(async () => undefined),
      onProtectedChatsRelocked: () => () => undefined,
    }));
    jest.doMock('../../../src/services/pinThrottle', () => ({
      pinWaitRemaining: jest.fn(async () => 0),
      recordPinFailure: jest.fn(async () => 0),
      recordPinSuccess: jest.fn(async () => undefined),
      formatWait: (s: number) => `${s}s`,
    }));
    const { useChatStore } = require('../../../src/stores/chatStore');
    useChatStore.setState({ conversations: [{ id: 'c1', title: 'Locked', messages: [], createdAt: '', updatedAt: '', pinVerifier: 'v1' }] });
    const { ChatPinGate } = require('../../../src/components/ChatPinGate');
    const view = rtl.render(React.createElement(ChatPinGate, { conversationId: 'c1' }));
    expect(view.getByLabelText('Chat PIN')).toBeTruthy();
    expect(view.getByLabelText('Back to chats').props.accessibilityRole).toBe('button');
    const unlock = view.getByLabelText('Unlock this chat');
    expect(unlock.props.accessibilityRole).toBe('button');
    expect(unlock.props.accessibilityState).toMatchObject({ disabled: true });
    await rtl.act(async () => { rtl.fireEvent.changeText(view.getByLabelText('Chat PIN'), '1234'); });
    expect(view.getByLabelText('Unlock this chat').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('labels the project PIN controls and clears the typed PIN when the project changes', async () => {
    const rtl = requireRTL();
    const React = require('react');
    jest.doMock('../../../src/stores/protectedProjectStorage', () => ({
      isProtectedProjectUnlocked: () => false,
      unlockProject: jest.fn(async () => undefined),
    }));
    jest.doMock('../../../src/services/pinThrottle', () => ({
      pinWaitRemaining: jest.fn(async () => 0),
      recordPinFailure: jest.fn(async () => 0),
      recordPinSuccess: jest.fn(async () => undefined),
      formatWait: (s: number) => `${s}s`,
    }));
    const { useProjectStore } = require('../../../src/stores/projectStore');
    useProjectStore.setState({
      projects: [
        { id: 'p1', name: 'One', pinVerifier: 'v1' },
        { id: 'p2', name: 'Two', pinVerifier: 'v2' },
      ],
    });
    const { ProjectPinGate } = require('../../../src/components/ProjectPinGate');
    const view = rtl.render(React.createElement(ProjectPinGate, { projectId: 'p1' }));
    expect(view.getByLabelText('Project PIN')).toBeTruthy();
    expect(view.getByLabelText('Back to projects').props.accessibilityRole).toBe('button');
    const unlock = view.getByLabelText('Unlock project');
    expect(unlock.props.accessibilityRole).toBe('button');
    expect(unlock.props.accessibilityState).toMatchObject({ disabled: true });
    await rtl.act(async () => { rtl.fireEvent.changeText(view.getByLabelText('Project PIN'), '1234'); });
    expect(view.getByLabelText('Unlock project').props.accessibilityState).toMatchObject({ disabled: false });
    view.rerender(React.createElement(ProjectPinGate, { projectId: 'p2' }));
    expect(view.getByLabelText('Project PIN').props.value).toBe('');
  });
});

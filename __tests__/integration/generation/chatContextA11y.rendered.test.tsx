/** Accessibility labels and states in the chat memory, instructions and compression settings. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { seedApp } from '../../harness/monkeySeed';

it('labels chat context controls and exposes selected, disabled and busy states', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  seedApp('full');
  const { useChatStore } = require('../../../src/stores');
  const conv = useChatStore.getState().conversations[0];
  useChatStore.setState({ activeConversationId: conv.id });
  const { ChatContextSection } = require('../../../src/components/GenerationSettingsModal/ChatContextSection');
  const view = rtl.render(React.createElement(ChatContextSection));

  expect(view.getByText('Memory size (context)').props.accessibilityRole).toBe('header');
  expect(view.getByText('Instructions for this chat').props.accessibilityRole).toBe('header');
  expect(view.getByLabelText('Instructions for this chat')).toBeTruthy();
  expect(view.getByLabelText('Use 4K manual context').props.accessibilityState).toBeTruthy();
  expect(view.getByTestId('convert-workspace').props.accessibilityLabel).toBe('Convert the Atlantis workspace folder to Markdown files');
  expect(view.getByTestId('convert-workspace').props.accessibilityRole).toBe('button');
  const compress = view.getByLabelText('Compress older messages now');
  expect(compress.props.accessibilityRole).toBe('button');
  expect(compress.props.accessibilityState).toMatchObject({ disabled: false, busy: false });
});

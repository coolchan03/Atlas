/** Agent portrait editor and custom image fallback (blueprint addendum C02, T03). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockPickImage = jest.fn();
const mockKeepLocalCopy = jest.fn();
jest.mock('@react-native-documents/picker', () => ({
  pick: (...args: unknown[]) => mockPickImage(...args),
  keepLocalCopy: (...args: unknown[]) => mockKeepLocalCopy(...args),
  types: { images: 'image' },
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'canceled' },
}));

beforeEach(() => {
  installNativeBoundary({ fs: true });
  mockPickImage.mockReset();
  mockKeepLocalCopy.mockReset();
});

it('previews the portrait, chooses a built-in variant, framing and favorite', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentPortraitEditor } = require('../../../src/agents/AgentPortraitEditor');
  const onChange = jest.fn();
  const view = rtl.render(React.createElement(AgentPortraitEditor, {
    agent: { id: 'coder', name: 'Coder', description: 'Writes code' },
    onChange,
  }));
  expect(view.getByTestId('agent-portrait-editor')).toBeTruthy();
  expect(view.getByTestId('agent-portrait-preview')).toBeTruthy();
  expect(view.getByTestId('agent-portrait-chat-preview')).toBeTruthy();
  expect(view.getByTestId('agent-portrait-hero-preview')).toBeTruthy();
  expect(view.getByTestId('agent-portrait-large-preview')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('agent-portrait-option-research'));
  expect(onChange).toHaveBeenCalledWith({ portraitId: 'research', portraitUri: undefined });
  rtl.fireEvent.press(view.getByTestId('agent-portrait-style-portrait'));
  expect(onChange).toHaveBeenCalledWith({ portraitStyle: 'portrait' });
  rtl.fireEvent(view.getByTestId('agent-favorite-toggle'), 'valueChange', true);
  expect(onChange).toHaveBeenCalledWith({ favorite: true });
  view.unmount();
});

it('imports and removes a custom image from the device', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentPortraitEditor } = require('../../../src/agents/AgentPortraitEditor');
  mockPickImage.mockResolvedValue([{ uri: 'content://photo', name: 'shelly.png' }]);
  mockKeepLocalCopy.mockResolvedValue([{ status: 'success', localUri: 'file:///docs/shelly.png' }]);
  const onChange = jest.fn();
  const view = rtl.render(React.createElement(AgentPortraitEditor, {
    agent: { id: 'mine', name: 'My helper' },
    onChange,
  }));
  rtl.fireEvent.press(view.getByTestId('agent-portrait-custom'));
  await rtl.waitFor(() => expect(onChange).toHaveBeenCalledWith({ portraitUri: 'file:///docs/shelly.png', portraitStyle: 'portrait' }));
  view.unmount();

  const second = rtl.render(React.createElement(AgentPortraitEditor, {
    agent: { id: 'mine', name: 'My helper', portraitUri: 'file:///docs/shelly.png', portraitStyle: 'portrait' },
    onChange,
  }));
  expect(second.getByTestId('agent-portrait-image')).toBeTruthy();
  rtl.fireEvent.press(second.getByTestId('agent-portrait-remove'));
  expect(onChange).toHaveBeenCalledWith({ portraitUri: undefined });
  // Picking a built-in portrait clears the custom image, so the new choice takes effect at once.
  rtl.fireEvent.press(second.getByTestId('agent-portrait-option-research'));
  expect(onChange).toHaveBeenCalledWith({ portraitId: 'research', portraitUri: undefined });
  second.unmount();
});

it('falls back to the role illustration when a custom image cannot load', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { AgentPortrait } = require('../../../src/agents/AgentPortrait');
  const view = rtl.render(React.createElement(AgentPortrait, {
    agent: { id: 'coder', name: 'Coder', portraitUri: 'file:///missing.png' },
    testID: 'coder-portrait',
  }));
  const wrapper = view.getByTestId('coder-portrait');
  expect(wrapper.props.accessibilityLabel).toBe('Coder portrait');
  rtl.fireEvent(view.getByTestId('coder-portrait-image'), 'error');
  expect(view.getByTestId('coder-portrait-art')).toBeTruthy();
  view.unmount();
});

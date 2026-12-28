import React from 'react';
import * as rtl from '@testing-library/react-native';
import { MenuSheet } from '../../../src/artifacts/editors/MenuSheet';
import { PromptSheet } from '../../../src/artifacts/editors/PromptSheet';
function wrap(node: React.ReactElement) {
  return rtl.render(node);
}

describe('dialog content stops backdrop close', () => {
  it('keeps a menu open when its card is pressed and closes from the scrim', () => {
    const onClose = jest.fn();
    const view = wrap(
      <MenuSheet visible title="New file" items={[{ id: 'doc', label: 'Document', icon: 'file-text', onPress: jest.fn() }]} onClose={onClose} />,
    );
    rtl.fireEvent.press(view.getByText('New file'));
    expect(onClose).not.toHaveBeenCalled();
    rtl.fireEvent.press(view.getByLabelText('Close menu'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps a prompt open when its card is pressed and cancels from the scrim', () => {
    const onCancel = jest.fn();
    const view = wrap(
      <PromptSheet visible title="Rename" label="Name" confirm="Save" onSubmit={jest.fn()} onCancel={onCancel} />,
    );
    rtl.fireEvent.press(view.getByText('Rename'));
    expect(onCancel).not.toHaveBeenCalled();
    rtl.fireEvent.press(view.getByLabelText('Close'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

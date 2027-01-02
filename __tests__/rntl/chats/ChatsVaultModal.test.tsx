import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ChatsVaultModal } from '../../../src/chats/ChatsVaultModal';

describe('ChatsVaultModal', () => {
  it('keeps Open disabled for a short PIN and enables it at four digits', () => {
    const onOpen = jest.fn();
    const view = render(<ChatsVaultModal visible pin="" error="" busy={false} onPin={jest.fn()} onClose={jest.fn()} onOpen={onOpen} />);
    expect(view.getByLabelText('Vault PIN')).toBeTruthy();
    expect(view.getByTestId('vault-open').props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('vault-open').props.accessibilityLabel).toBe('Open vault');
    fireEvent.press(view.getByTestId('vault-open'));
    expect(onOpen).not.toHaveBeenCalled();
    view.rerender(<ChatsVaultModal visible pin="1234" error="" busy={false} onPin={jest.fn()} onClose={jest.fn()} onOpen={onOpen} />);
    expect(view.getByTestId('vault-open').props.accessibilityState).toMatchObject({ disabled: false });
    fireEvent.press(view.getByTestId('vault-open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows an alert for a wrong PIN and keeps both buttons disabled while unlocking', () => {
    const onClose = jest.fn();
    const view = render(<ChatsVaultModal visible pin="1234" error="Nothing opened with that PIN." busy={false} onPin={jest.fn()} onClose={onClose} onOpen={jest.fn()} />);
    expect(view.getByTestId('vault-error').props.accessibilityRole).toBe('alert');
    expect(view.getByText('Nothing opened with that PIN.')).toBeTruthy();

    view.rerender(<ChatsVaultModal visible pin="1234" error="" busy onPin={jest.fn()} onClose={onClose} onOpen={jest.fn()} />);
    expect(view.getByTestId('vault-open').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(view.getByTestId('vault-cancel').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(view.getByTestId('vault-cancel'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps digits only and calls onPin with the cleaned PIN', () => {
    const onPin = jest.fn();
    const view = render(<ChatsVaultModal visible pin="" error="" busy={false} onPin={onPin} onClose={jest.fn()} onOpen={jest.fn()} />);
    fireEvent.changeText(view.getByTestId('vault-pin-input'), '12a34');
    expect(onPin).toHaveBeenCalledWith('1234');
  });
});

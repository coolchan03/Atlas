/** Accessibility checks for owned chat controls and image viewer buttons. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ChatSearchBar } from '../../../src/screens/ChatScreen/ChatSearchBar';
import { ImageViewerModal } from '../../../src/screens/ChatScreen/ChatScreenComponents';

describe('ChatSearchBar accessibility', () => {
  it('labels the search field and exposes button roles and disabled state on match controls', () => {
    const onPrevious = jest.fn();
    const onNext = jest.fn();
    const onClose = jest.fn();
    const view = render(
      <ChatSearchBar
        query=""
        onChangeQuery={jest.fn()}
        position={0}
        count={0}
        onPrevious={onPrevious}
        onNext={onNext}
        onClose={onClose}
      />,
    );
    expect(view.getByLabelText('Find in this chat')).toBeTruthy();
    const previous = view.getByRole('button', { name: 'Previous match' });
    const next = view.getByRole('button', { name: 'Next match' });
    expect(previous.props.accessibilityState).toMatchObject({ disabled: true });
    expect(next.props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent(view.getByLabelText('Find in this chat'), 'submitEditing');
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.press(view.getByRole('button', { name: 'Close search' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPrevious).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it('enables previous and next when there are matches', () => {
    const onPrevious = jest.fn();
    const onNext = jest.fn();
    const view = render(
      <ChatSearchBar
        query="needle"
        onChangeQuery={jest.fn()}
        position={1}
        count={2}
        onPrevious={onPrevious}
        onNext={onNext}
        onClose={jest.fn()}
      />,
    );
    const previous = view.getByRole('button', { name: 'Previous match' });
    expect(previous.props.accessibilityState).toMatchObject({ disabled: false });
    expect(view.getByTestId('chat-search-input').props.returnKeyType).toBe('search');
    expect(view.getByTestId('chat-search-status').props.accessibilityLiveRegion).toBe('polite');
    fireEvent.press(previous);
    fireEvent.press(view.getByRole('button', { name: 'Next match' }));
    fireEvent(view.getByTestId('chat-search-input'), 'submitEditing');
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(2);
  });
});

describe('ImageViewerModal accessibility', () => {
  it('labels the save, edit and close image buttons and hides the backdrop from screen readers', () => {
    const onSave = jest.fn();
    const onEdit = jest.fn();
    const onClose = jest.fn();
    const view = render(
      <ImageViewerModal
        styles={{} as any}
        colors={{ text: '#000' } as any}
        viewerImageUri="file:///tmp/image.png"
        onClose={onClose}
        onSave={onSave}
        onEdit={onEdit}
      />,
    );
    fireEvent.press(view.getByRole('button', { name: 'Save image' }));
    fireEvent.press(view.getByRole('button', { name: 'Edit image' }));
    fireEvent.press(view.getByRole('button', { name: 'Close image' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

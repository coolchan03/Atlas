import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ProjectSetupRetryNotice } from '../../../src/screens/ProjectSetupRetryNotice';

describe('ProjectSetupRetryNotice', () => {
  it('labels the retry button and marks it busy and disabled while retrying', () => {
    const onRetry = jest.fn();
    const view = render(<ProjectSetupRetryNotice state={{ error: 'Disk is full' }} busy={false} onRetry={onRetry} />);
    const button = view.getByRole('button', { name: 'Retry project setup' });
    fireEvent.press(button);
    expect(onRetry).toHaveBeenCalledTimes(1);

    view.rerender(<ProjectSetupRetryNotice state={{ error: 'Disk is full' }} busy onRetry={onRetry} />);
    const busyButton = view.getByRole('button', { name: 'Retry project setup' });
    expect(busyButton.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(view.getByText('Retrying setup…')).toBeTruthy();
  });
});

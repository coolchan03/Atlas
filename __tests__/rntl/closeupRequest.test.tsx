import React from 'react';
import { render } from '@testing-library/react-native';
import { CloseupRequestCard } from '../../src/photo/CloseupRequestCard';
import { parseCloseupRequest } from '../../src/photo/closeupRequest';

it('shows a prompt to take the second photo when the model asks for a closeup', () => {
  const request = parseCloseupRequest({ reason: 'check the leaf veins' });
  expect(request).not.toBeNull();
  const view = render(<CloseupRequestCard request={request!} onTakeSecondPhoto={jest.fn()} onSkip={jest.fn()} />);
  expect(view.getByText('Take a second photo with the torch on: check the leaf veins')).toBeTruthy();
});

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BusinessProfileTab } from '../../../src/practice/BusinessProfileTab';
import { getBusinessProfile, useBusinessProfiles } from '../../../src/business/businessProfile';

beforeEach(() => useBusinessProfiles.setState({ byProject: {} }));

it('edits and saves the Business Profile, including on blur, and keeps list items clean', () => {
  const screen = render(<BusinessProfileTab projectId="p1" />);
  expect(screen.getByTestId('biz-profile').props).toBeTruthy();
  expect(screen.getByText(/No Business Profile saved yet/)).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('biz-profile-businessName'), 'Example Advisory');
  fireEvent.changeText(screen.getByTestId('biz-profile-serviceArea'), 'Austin, Texas');
  fireEvent.changeText(screen.getByTestId('biz-profile-services'), 'Tax planning\nBookkeeping, ');
  fireEvent.changeText(screen.getByTestId('biz-profile-idealClients'), 'Restaurants under 20 staff');
  fireEvent.changeText(screen.getByTestId('biz-profile-cannotClaim'), 'No guaranteed refunds.');
  fireEvent.changeText(screen.getByTestId('biz-profile-brandVoice'), 'Plain, practical, no hype.');
  fireEvent.changeText(screen.getByTestId('biz-profile-platforms'), 'LinkedIn, Email');
  fireEvent.press(screen.getByTestId('biz-profile-save'));

  const saved = getBusinessProfile('p1');
  expect(saved.businessName).toBe('Example Advisory');
  expect(saved.serviceArea).toBe('Austin, Texas');
  expect(saved.services).toEqual(['Tax planning', 'Bookkeeping']);
  expect(saved.idealClients).toEqual(['Restaurants under 20 staff']);
  expect(saved.cannotClaim).toBe('No guaranteed refunds.');
  expect(saved.brandVoice).toBe('Plain, practical, no hype.');
  expect(saved.platforms).toEqual(['LinkedIn', 'Email']);
  expect(screen.getByTestId('biz-profile-status').props.children).toMatch(/Profile saved/);
  expect(screen.getByTestId('biz-profile-services').props.value).toBe('Tax planning\nBookkeeping');

  // Leaving a field also saves it.
  fireEvent.changeText(screen.getByTestId('biz-profile-tone'), 'Warm and direct');
  fireEvent(screen.getByTestId('biz-profile-tone'), 'blur');
  expect(getBusinessProfile('p1').tone).toBe('Warm and direct');
  expect(screen.getByTestId('biz-profile-status').props.children).toBe('Saved.');
  expect(screen.getByText(/Saved profile for Example Advisory/)).toBeTruthy();
});

it('starts clean when the project changes and explains when no project is open', () => {
  useBusinessProfiles.getState().saveProfile('p1', {
    ...getBusinessProfile('p1'), businessName: 'Example Advisory', services: ['Tax planning'],
  });
  const screen = render(<BusinessProfileTab projectId="p1" />);
  expect(screen.getByTestId('biz-profile-businessName').props.value).toBe('Example Advisory');
  screen.rerender(<BusinessProfileTab projectId="p2" />);
  expect(screen.getByTestId('biz-profile-businessName').props.value).toBe('');
  expect(screen.getByText(/No Business Profile saved yet/)).toBeTruthy();

  screen.rerender(<BusinessProfileTab />);
  expect(screen.getByTestId('biz-profile-no-project')).toBeTruthy();
  expect(screen.queryByTestId('biz-profile-save')).toBeNull();
});

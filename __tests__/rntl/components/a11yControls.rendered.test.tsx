/**
 * Shared controls keep their labels, roles, touch targets and disabled states for screen readers.
 * These render tests cover the audit fixes: PulsatingIcon, CustomAlert, Select, EmptyState and ErrorState.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../src/components/AppSheet', () => ({
  AppSheet: ({ visible, children }: any) => {
    if (!visible) return null;
    const { View, Text: T } = require('react-native');
    return <View testID="app-sheet"><T>{children}</T></View>;
  },
}));

import { PulsatingIcon } from '../../../src/components/onboarding/PulsatingIcon';
import { CustomAlert } from '../../../src/components/CustomAlert';
import { Select } from '../../../src/components/Select';
import { EmptyState } from '../../../src/components/EmptyState';
import { ErrorState } from '../../../src/components/ErrorState';

describe('PulsatingIcon', () => {
  it('is a labelled button that opens the setup tips', () => {
    const onPress = jest.fn();
    const { getByRole } = render(<PulsatingIcon onPress={onPress} />);
    const button = getByRole('button', { name: 'Open Atlantis setup tips' });
    fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('CustomAlert', () => {
  it('announces each action button by its text and runs it', () => {
    const onPress = jest.fn();
    const { getByRole } = render(
      <CustomAlert visible title="Delete chat?" message="This cannot be undone." buttons={[{ text: 'Delete', onPress, style: 'destructive' }]} />,
    );
    const button = getByRole('button', { name: 'Delete' });
    fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disables its buttons while the alert is loading, so a second tap cannot repeat the action', () => {
    const onPress = jest.fn();
    const { getByRole } = render(
      <CustomAlert visible title="Saving" loading buttons={[{ text: 'Continue', onPress }]} />,
    );
    const button = getByRole('button', { name: 'Continue' });
    expect(button.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('Select', () => {
  const options = [
    { id: 'calm', label: 'Calm', hint: 'No sudden sounds' },
    { id: 'focus', label: 'Focus' },
  ];

  it('shows the current choice and lets the person pick another one', () => {
    const onChange = jest.fn();
    const { getByRole, getByText } = render(
      <Select label="Mood" options={options} value="calm" onChange={onChange} testID="mood" />,
    );
    const field = getByRole('button', { name: 'Mood: Calm' });
    fireEvent.press(field);
    const option = getByRole('radio', { name: 'Focus' });
    fireEvent.press(option);
    expect(onChange).toHaveBeenCalledWith('focus');
    expect(getByText('Mood')).toBeTruthy();
  });

  it('opens a multi-select list with a labelled Done button', () => {
    const onToggle = jest.fn();
    const { getByRole } = render(
      <Select label="Topics" options={options} values={['calm']} multiple onToggle={onToggle} testID="topics" />,
    );
    fireEvent.press(getByRole('button', { name: 'Topics: 1 chosen' }));
    const checkbox = getByRole('checkbox', { name: 'Calm. No sudden sounds' });
    fireEvent.press(checkbox);
    expect(onToggle).toHaveBeenCalledWith('calm');
    expect(getByRole('button', { name: 'Done choosing' })).toBeTruthy();
  });
});

describe('EmptyState and ErrorState actions', () => {
  it('marks a disabled empty-state action as disabled', () => {
    const { getByRole } = render(
      <EmptyState icon="inbox" title="No chats yet" body="Start a chat to see it here." action={{ label: 'New chat', onPress: jest.fn(), disabled: true }} />,
    );
    const button = getByRole('button', { name: 'New chat' });
    expect(button.props.accessibilityState.disabled).toBe(true);
  });

  it('keeps the retry button labelled and announces when it is disabled', () => {
    const { getByRole } = render(
      <ErrorState message="Could not save." retry={{ onPress: jest.fn(), disabled: true }} />,
    );
    const button = getByRole('button', { name: 'Try again' });
    expect(button.props.accessibilityState.disabled).toBe(true);
  });

  it('renders plain text content as a fallback when no action is given', () => {
    const { queryByRole, getByRole } = render(<EmptyState icon="inbox" title="Nothing here" body="Nothing to do yet." />);
    expect(queryByRole('button')).toBeNull();
    expect(getByRole('header', { name: 'Nothing here' })).toBeTruthy();
  });
});

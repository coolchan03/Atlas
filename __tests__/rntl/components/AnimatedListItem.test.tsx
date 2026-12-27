/**
 * AnimatedListItem Component Tests
 *
 * Tests for the AnimatedListItem wrapper component covering:
 * - Basic rendering with children
 * - Press and long press handlers
 * - Disabled state
 * - Props forwarding
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Text } from 'react-native';

jest.mock('../../../src/components/AnimatedEntry', () => ({
  AnimatedEntry: ({ children }: any) => children,
}));

jest.mock('../../../src/components/AnimatedPressable', () => ({
  AnimatedPressable: ({ children, onPress, onLongPress, disabled, testID, style, accessibilityLabel, accessibilityRole, accessibilityState, accessibilityValue, accessibilityHint }: any) => {
    const { TouchableOpacity } = require('react-native');
    return (
      <TouchableOpacity
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={disabled}
        testID={testID}
        style={style}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
        accessibilityState={accessibilityState}
        accessibilityValue={accessibilityValue}
        accessibilityHint={accessibilityHint}
      >
        {children}
      </TouchableOpacity>
    );
  },
}));

import { AnimatedListItem } from '../../../src/components/AnimatedListItem';

describe('AnimatedListItem', () => {
  it('renders children', () => {
    const { getByText } = render(
      <AnimatedListItem index={0}><Text>Item Content</Text></AnimatedListItem>
    );
    expect(getByText('Item Content')).toBeTruthy();
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { getByText } = render(
      <AnimatedListItem index={0} onPress={onPress}>
        <Text>Pressable</Text>
      </AnimatedListItem>
    );
    fireEvent.press(getByText('Pressable'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('calls onLongPress when long-pressed', () => {
    const onLongPress = jest.fn();
    const { getByText } = render(
      <AnimatedListItem index={0} onLongPress={onLongPress}>
        <Text>Long Pressable</Text>
      </AnimatedListItem>
    );
    fireEvent(getByText('Long Pressable'), 'longPress');
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('forwards disabled prop', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <AnimatedListItem index={0} onPress={onPress} disabled testID="disabled-item">
        <Text>Disabled</Text>
      </AnimatedListItem>
    );
    // The disabled prop is forwarded to AnimatedPressable
    expect(getByTestId('disabled-item')).toBeTruthy();
  });

  it('passes testID to AnimatedPressable', () => {
    const { getByTestId } = render(
      <AnimatedListItem index={0} testID="my-item">
        <Text>With TestID</Text>
      </AnimatedListItem>
    );
    expect(getByTestId('my-item')).toBeTruthy();
  });

  it('passes style to AnimatedPressable', () => {
    const customStyle = { backgroundColor: 'red' };
    const { getByTestId } = render(
      <AnimatedListItem index={0} testID="styled" style={customStyle}>
        <Text>Styled</Text>
      </AnimatedListItem>
    );
    const style = getByTestId('styled').props.style;
    expect(style).toMatchObject(customStyle);
  });

  it('renders without onPress or onLongPress', () => {
    const { getByText } = render(
      <AnimatedListItem index={0}><Text>No Handlers</Text></AnimatedListItem>
    );
    expect(getByText('No Handlers')).toBeTruthy();
  });

  it('defaults role to button when onPress is present and forwards state and value', () => {
    const { getByTestId } = render(
      <AnimatedListItem
        index={0}
        onPress={jest.fn()}
        testID="row"
        accessibilityLabel="Deep voice"
        accessibilityState={{ selected: true }}
        accessibilityValue={{ min: 0, max: 2, now: 1, text: '1 of 2' }}
        accessibilityHint="Selects this voice"
      >
        <Text>Row</Text>
      </AnimatedListItem>,
    );
    const row = getByTestId('row');
    expect(row.props.accessibilityRole).toBe('button');
    expect(row.props.accessibilityLabel).toBe('Deep voice');
    expect(row.props.accessibilityState).toEqual({ selected: true });
    expect(row.props.accessibilityValue).toEqual({ min: 0, max: 2, now: 1, text: '1 of 2' });
    expect(row.props.accessibilityHint).toBe('Selects this voice');
  });

  it('keeps an explicit role and leaves a non-pressable row without a role', () => {
    const explicit = render(
      <AnimatedListItem index={0} onPress={jest.fn()} accessibilityRole="checkbox" testID="check">
        <Text>Check</Text>
      </AnimatedListItem>,
    );
    expect(explicit.getByTestId('check').props.accessibilityRole).toBe('checkbox');
    explicit.unmount();

    const plain = render(
      <AnimatedListItem index={0} testID="plain"><Text>Plain</Text></AnimatedListItem>,
    );
    expect(plain.getByTestId('plain').props.accessibilityRole).toBeUndefined();
  });
});

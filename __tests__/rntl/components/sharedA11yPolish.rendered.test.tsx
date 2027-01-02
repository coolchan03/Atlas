import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { AnimatedPressable } from '../../../src/components/AnimatedPressable';
import { FindOnPageBar } from '../../../src/components/FindOnPageBar';
import { NumberField } from '../../../src/components/NumberField';
import { NumericStepper } from '../../../src/components/NumericStepper';
import { SwipeRow } from '../../../src/components/SwipeRow';
import { useFindOnPage } from '../../../src/search/findOnPage';

jest.mock('../../../src/services/haptics', () => ({ triggerHaptic: jest.fn() }));

describe('shared accessibility polish', () => {
  it('gives AnimatedPressable a default button role and merges the disabled state', () => {
    const { getByTestId } = render(
      <AnimatedPressable onPress={jest.fn()} disabled accessibilityState={{ selected: true }} testID="pressable">
        <Text>Press</Text>
      </AnimatedPressable>,
    );
    const button = getByTestId('pressable');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityState).toMatchObject({ selected: true, disabled: true });
  });

  it('labels the stepper controls and exposes their disabled state', () => {
    const { getByLabelText } = render(
      <NumericStepper label="Count" value={5} min={5} max={10} step={1} onChange={jest.fn()} />,
    );
    const decrease = getByLabelText('Decrease Count');
    const increase = getByLabelText('Increase Count');
    expect(decrease.props.accessibilityRole).toBe('button');
    expect(decrease.props.accessibilityState).toMatchObject({ disabled: true });
    expect(increase.props.accessibilityRole).toBe('button');
    expect(increase.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('keeps the SwipeRow sheet open when its own surface is pressed and labels every action', () => {
    const onPress = jest.fn();
    const del = jest.fn();
    const { getByTestId, getByLabelText, queryByTestId } = render(
      <SwipeRow title="My tune" testID="row" onPress={onPress} actions={[
        { id: 'delete', label: 'Delete', icon: 'trash-2', destructive: true, onPress: del },
      ]}>
        <Text>My tune</Text>
      </SwipeRow>,
    );
    expect(getByTestId('row').props.accessibilityRole).toBe('button');
    expect(getByLabelText('Delete').props.accessibilityRole).toBe('button');
    fireEvent(getByTestId('row'), 'longPress');
    expect(getByTestId('row-sheet').props.accessibilityViewIsModal).toBe(true);
    expect(getByTestId('sheet-action-delete').props.accessibilityRole).toBe('button');
    expect(getByTestId('row-sheet').props.onStartShouldSetResponder()).toBe(true);
    expect(queryByTestId('sheet-action-delete')).toBeTruthy();
    fireEvent.press(getByTestId('row-sheet-backdrop'));
    expect(queryByTestId('sheet-action-delete')).toBeNull();
  });

  it('passes through keyboardType and onSubmitEditing in NumberField', () => {
    const onChange = jest.fn();
    const onSubmit = jest.fn();
    const { getByTestId } = render(
      <NumberField testID="number" value={5} decimals commitOnBlur keyboardType="numeric" onChange={onChange} onSubmitEditing={onSubmit} />,
    );
    const input = getByTestId('number');
    expect(input.props.keyboardType).toBe('numeric');
    fireEvent.changeText(input, '12.5');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent(input, 'submitEditing', { nativeEvent: { text: '12.5' } });
    expect(onChange).toHaveBeenCalledWith(12.5);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('announces the find-on-page bar and gives its close button a full target', () => {
    useFindOnPage.setState({ text: 'Passphrase Lock', at: 1 });
    const { getByTestId, getByLabelText } = render(<FindOnPageBar />);
    expect(getByTestId('find-on-page').props.accessibilityLiveRegion).toBe('polite');
    const close = getByLabelText('Close find on page');
    expect(close.props.accessibilityRole).toBe('button');
    const flat = Object.assign({}, ...[close.props.style].flat(3).filter(Boolean));
    expect(flat.minHeight).toBeGreaterThanOrEqual(48);
    fireEvent.press(close);
    expect(useFindOnPage.getState().text).toBeNull();
  });
});

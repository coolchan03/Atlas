/** Number field in Hypothesis Lab: keeps partial text such as "0." while passing only valid numbers to settings. */
import React, { useState } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LabeledNumberInput } from '../../../src/hypothesis/ui/controls';

const Harness: React.FC<{ initial: number }> = ({ initial }) => {
  const [value, setValue] = useState(initial);
  return <LabeledNumberInput label="Train share" hint="Fraction" value={value} onChange={setValue} testID="number-input" />;
};

it('lets a person type a decimal without the field snapping or losing the dot', () => {
  const view = render(<Harness initial={0.6} />);
  const input = view.getByTestId('number-input');
  fireEvent.changeText(input, '0.');
  expect(view.getByTestId('number-input').props.value).toBe('0.');
  fireEvent.changeText(input, '0.65');
  expect(view.getByTestId('number-input').props.value).toBe('0.65');
  fireEvent.changeText(input, '');
  expect(view.getByTestId('number-input').props.value).toBe('');
  fireEvent(view.getByTestId('number-input'), 'blur');
  expect(view.getByTestId('number-input').props.value).toBe('0.65');
});

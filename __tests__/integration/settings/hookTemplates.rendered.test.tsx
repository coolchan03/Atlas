/** A ready-made hook fills the form; adding it saves a working hook. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { HooksScreen } from '../../../src/settings/HooksScreen';
import { useHookStore } from '../../../src/extensions/hookStore';

it('fills the form from a ready-made hook and saves it', () => {
  const view = render(<HooksScreen embedded />);
  fireEvent.press(view.getByTestId('hook-template-disk-space'));
  fireEvent.press(view.getByTestId('hook-add'));
  expect(useHookStore.getState().hooks).toEqual([expect.objectContaining({ name: 'Stop tools when the disk is nearly full', event: 'pre_tool_call', enabled: true })]);
});

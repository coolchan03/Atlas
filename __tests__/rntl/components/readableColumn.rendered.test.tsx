/**
 * Screens fill the window on every size. No screen is capped in a centred column with side borders.
 */
import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { ReadableColumn, readableContentStyle } from '../../../src/components/ReadableColumn';

describe('ReadableColumn', () => {
  it('fills the window and is never capped', () => {
    const { getByTestId, toJSON } = render(<ReadableColumn><Text testID="body">Hello</Text></ReadableColumn>);
    expect(getByTestId('body')).toBeTruthy();
    expect(JSON.stringify(toJSON())).not.toContain('maxWidth');
  });

  it('gives every route the full window', () => {
    expect(readableContentStyle()).toEqual({});
  });
});

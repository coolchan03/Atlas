/** On a wide window the column is capped and centred; on a phone it fills the width. Window size is the device boundary, so it is the only thing faked. */
import React from 'react';
import { Text, useWindowDimensions } from 'react-native';
import { render } from '@testing-library/react-native';
import { ReadableColumn, READABLE_COLUMN_WIDTH } from '../../../src/components/ReadableColumn';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 1280, height: 800, scale: 1, fontScale: 1 })),
}));
const mockedDims = useWindowDimensions as unknown as jest.Mock;
const dims = (width: number) => ({ width, height: 800, scale: 1, fontScale: 1 });

it('caps the column on a wide window and fills a phone', () => {
  mockedDims.mockReturnValue(dims(1280));
  const wide = render(<ReadableColumn><Text testID="body">Hello</Text></ReadableColumn>);
  const cappedStyle = JSON.stringify(wide.toJSON());
  expect(cappedStyle).toContain(`"maxWidth":${READABLE_COLUMN_WIDTH}`);
  wide.unmount();

  mockedDims.mockReturnValue(dims(412));
  const phone = render(<ReadableColumn><Text testID="body">Hello</Text></ReadableColumn>);
  expect(JSON.stringify(phone.toJSON())).not.toContain('maxWidth');
});

it('caps a plain stack screen on a wide window but leaves self-laid-out screens alone', () => {
  const { readableContentStyle } = require('../../../src/components/ReadableColumn');
  expect(readableContentStyle('Projects', 'expanded')).toMatchObject({ maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center' });
  expect(readableContentStyle('Chat', 'expanded')).toEqual({});
  expect(readableContentStyle('Projects', 'compact')).toEqual({});
});

it('caps only the bottom-bar pages that do not lay out for wide windows', () => {
  const { readableContentStyle, SELF_LAYOUT_TABS } = require('../../../src/components/ReadableColumn');
  expect(readableContentStyle('ModelsTab', 'expanded', SELF_LAYOUT_TABS)).toMatchObject({ maxWidth: READABLE_COLUMN_WIDTH });
  expect(readableContentStyle('HomeTab', 'expanded', SELF_LAYOUT_TABS)).toEqual({});
});

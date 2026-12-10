import React from 'react';
import { Text, useWindowDimensions } from 'react-native';
import { render } from '@testing-library/react-native';
import { PaneLayout } from '../../../src/components/PaneLayout';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 1200, height: 800, scale: 1, fontScale: 1 })),
}));

const mockedDims = useWindowDimensions as unknown as jest.Mock;

const three = [<Text key="a">one</Text>, <Text key="b">two</Text>, <Text key="c">three</Text>];

describe('PaneLayout', () => {
  afterEach(() => {
    mockedDims.mockReturnValue({ width: 1200, height: 800, scale: 1, fontScale: 1 });
  });

  it('shows all three panes side by side on a wide window', () => {
    const { getByTestId, queryByTestId } = render(<PaneLayout panes={3}>{three}</PaneLayout>);
    expect(getByTestId('pane-0')).toBeTruthy();
    expect(getByTestId('pane-2')).toBeTruthy();
    expect(queryByTestId('pane-3')).toBeNull();
  });

  it('drops panes instead of squeezing them when the window is too small', () => {
    mockedDims.mockReturnValue({ width: 500, height: 400, scale: 1, fontScale: 1 });
    const { getByTestId, queryByTestId } = render(<PaneLayout panes={3}>{three}</PaneLayout>);
    expect(getByTestId('pane-0')).toBeTruthy();
    expect(queryByTestId('pane-1')).toBeNull();
  });
});

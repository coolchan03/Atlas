import React from 'react';
import { Text } from 'react-native';
import { render, act, waitFor } from '@testing-library/react-native';
import { lazyScreen } from '../../../src/navigation/lazyScreen';

describe('lazyScreen', () => {
  it('shows a loading view, then renders the loaded screen with its props', async () => {
    let finish: ((module: { default: React.ComponentType<any> }) => void) | undefined;
    const load = () => new Promise<{ default: React.ComponentType<any> }>((resolve) => { finish = resolve; });
    const Screen = lazyScreen(load);
    const view = render(<Screen label="Ready now" />);
    expect(view.getByTestId('screen-loading')).toBeTruthy();

    await act(async () => {
      finish?.({ default: ({ label }: { label: string }) => <Text>{label}</Text> });
    });
    await waitFor(() => expect(view.getByText('Ready now')).toBeTruthy());
    expect(view.queryByTestId('screen-loading')).toBeNull();
  });
});

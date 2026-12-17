import React from 'react';
import { Dimensions, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { useWindowDerived } from '../../../src/design/useWindowDerived';

describe('useWindowDerived', () => {
  it('re-renders when the derived value changes, not on every pixel of a resize', () => {
    let listener: (() => void) | undefined;
    let size = { width: 400, height: 800, scale: 1, fontScale: 1 };
    jest.spyOn(Dimensions, 'get').mockImplementation(() => size);
    jest.spyOn(Dimensions, 'addEventListener').mockImplementation((_e, fn: any) => { listener = fn; return { remove: jest.fn() } as any; });
    let renders = 0;
    const wide = (w: number) => w >= 840;
    const Probe = () => { renders += 1; return <Text>{useWindowDerived(wide) ? 'wide' : 'narrow'}</Text>; };
    const view = render(<Probe />);
    const before = renders;
    for (const w of [500, 600, 700, 800]) act(() => { size = { ...size, width: w }; listener?.(); });
    expect(renders).toBe(before);
    act(() => { size = { ...size, width: 900 }; listener?.(); });
    expect(view.getByText('wide')).toBeTruthy();
    expect(renders).toBe(before + 1);
  });
});

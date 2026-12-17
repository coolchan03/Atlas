/**
 * Under the phone top bar a main page keeps no top safe-area edge, because the bar already sits below the status bar.
 * Without this the page opened with an empty status-bar-sized gap above its title (device feedback, 0.0.269).
 */
import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { PhoneShellProvider, usePageTopEdges, withPhoneTopBar, showsPhoneTopBar } from '../../../src/phone/phoneTopBar';

const Probe: React.FC = () => <Text testID="edges">{JSON.stringify(usePageTopEdges())}</Text>;

const edgesOf = (phone: boolean, id: Parameters<typeof withPhoneTopBar>[0]) => {
  const Page = withPhoneTopBar(id, Probe);
  const view = render(<PhoneShellProvider value={phone}><Page /></PhoneShellProvider>);
  return JSON.parse(String(view.getByTestId('edges').props.children));
};

describe('page top edges under the phone top bar', () => {
  it('a phone page under the bar keeps no top edge', () => {
    expect(edgesOf(true, 'agents')).toEqual([]);
    expect(edgesOf(true, 'home')).toEqual([]);
  });

  it('More draws its own bar, so its page keeps the top edge', () => {
    expect(showsPhoneTopBar('more', true)).toBe(false);
    expect(edgesOf(true, 'more')).toEqual(['top']);
  });

  it('on a tablet or Windows, and outside the tabs, the page keeps the top edge', () => {
    expect(edgesOf(false, 'agents')).toEqual(['top']);
    expect(render(<Probe />).getByTestId('edges').props.children).toBe(JSON.stringify(['top']));
  });
});

/** A version leaves out what it cannot run, and Settings says which version has it. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ElsewhereFeaturesCard } from '../../../src/components/ElsewhereFeaturesCard';
import { connectionsAutomationTabs } from '../../../src/hubs/ConnectionsAutomationHubScreen';

const host = globalThis as { atlasHost?: unknown };
afterEach(() => { delete host.atlasHost; });

it('on Android lists the Windows features and offers no hooks tab', () => {
  const screen = render(<ElsewhereFeaturesCard />);
  expect(screen.getByText('Not in the Android version')).toBeTruthy();
  expect(screen.getByTestId('elsewhere-shell')).toBeTruthy();
  expect(screen.queryByTestId('elsewhere-pedometer')).toBeNull();
  expect(connectionsAutomationTabs().map((t) => t.id)).not.toContain('hooks');
});

it('on Windows lists the phone features and keeps hooks', () => {
  host.atlasHost = {};
  const screen = render(<ElsewhereFeaturesCard />);
  expect(screen.getByTestId('elsewhere-pedometer')).toBeTruthy();
  expect(screen.queryByTestId('elsewhere-shell')).toBeNull();
  expect(connectionsAutomationTabs().map((t) => t.id)).toContain('hooks');
});

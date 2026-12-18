/**
 * While the stop-all-tools switch is on, the chat says so and can release it, so a coding run is never blocked silently.
 */
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { ToolsStoppedBanner } from '../../../src/services/tools/ToolsStoppedBanner';
import { useToolKillSwitch } from '../../../src/services/tools/killSwitch';

beforeEach(() => { useToolKillSwitch.setState({ engaged: false }); });

it('is hidden when tools are running', () => {
  render(<ToolsStoppedBanner />);
  expect(screen.queryByTestId('tools-stopped-banner')).toBeNull();
});

it('shows while tools are stopped, and Release turns them back on', () => {
  useToolKillSwitch.setState({ engaged: true });
  render(<ToolsStoppedBanner />);
  expect(screen.getByText('Tools are stopped, so coding and other tool runs will not start.')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tools-stopped-release'));
  expect(useToolKillSwitch.getState().engaged).toBe(false);
});

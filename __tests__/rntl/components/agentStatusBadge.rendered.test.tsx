/** Shelly status badge: text always carries the state, and the picture is decorative (audit H05). */
import React from 'react';
import { render } from '@testing-library/react-native';
import { AgentStatusBadge } from '../../../src/components/AgentStatusBadge';

describe('AgentStatusBadge', () => {
  it('shows the plain status text and detail beside the picture', () => {
    const { getByTestId, getByText } = render(<AgentStatusBadge status="approval" detail="browser_click" />);
    expect(getByText('Waiting for your approval')).toBeTruthy();
    expect(getByText('browser_click')).toBeTruthy();
    expect(getByTestId('agent-status-badge').props.accessibilityLabel).toBe('Waiting for your approval. browser_click');
    expect(getByTestId('agent-status-badge-art')).toBeTruthy();
  });

  it('names working and idle states in words as well as art', () => {
    const working = render(<AgentStatusBadge status="working" compact />);
    expect(working.getByText('Working')).toBeTruthy();
    const idle = render(<AgentStatusBadge status="idle" />);
    expect(idle.getByText('Ready')).toBeTruthy();
  });
});

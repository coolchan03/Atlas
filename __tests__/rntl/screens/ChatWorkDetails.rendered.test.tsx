/** S2-03: the Work details line is compact, 48dp tall, and expands to show the stored tool rows. */
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('react-native-vector-icons/Feather', () => 'Icon');

import { WorkDetailsGroup } from '../../../src/screens/ChatScreen/WorkDetailsGroup';
import { makeWorkGroup } from '../../../src/screens/ChatScreen/workDetails';
import type { Message } from '../../../src/types';

const call: Message = {
  id: 'c1', role: 'assistant', content: 'Calculating.', timestamp: 1,
  toolCalls: [{ id: 't1', name: 'calculator', arguments: '{}' }],
};
const result: Message = { id: 'r1', role: 'tool', toolCallId: 't1', toolName: 'calculator', content: '4', timestamp: 2 };
const group = makeWorkGroup([call, result]);

describe('WorkDetailsGroup', () => {
  it('shows one collapsed Work details line and opens on tap', () => {
    const view = render(<WorkDetailsGroup item={group}><Text>Tool detail row</Text></WorkDetailsGroup>);
    expect(view.getByTestId('work-details-label')).toHaveTextContent('Work details · 1 step');
    expect(view.queryByTestId('work-details-content')).toBeNull();
    const toggle = view.getByTestId('work-details-toggle');
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(toggle.props.style).toMatchObject({ minHeight: 48 });

    fireEvent.press(toggle);
    expect(view.getByTestId('work-details-content')).toBeTruthy();
    expect(view.getByText('Tool detail row')).toBeTruthy();
    expect(view.getByTestId('work-details-toggle').props.accessibilityState).toEqual({ expanded: true });
    expect(view.getByLabelText('Work details · 1 step. Hide steps')).toBeTruthy();

    fireEvent.press(view.getByTestId('work-details-toggle'));
    expect(view.queryByTestId('work-details-content')).toBeNull();
  });

  it('starts open when advanced AI usage details are on', () => {
    const view = render(<WorkDetailsGroup item={group} defaultExpanded><Text>Tool detail row</Text></WorkDetailsGroup>);
    expect(view.getByTestId('work-details-content')).toBeTruthy();
    expect(view.getByText('Tool detail row')).toBeTruthy();
  });
});

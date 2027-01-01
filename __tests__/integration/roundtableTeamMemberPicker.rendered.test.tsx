/** Adding a custom team role trims the name before it is used in the member instructions. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { TeamMemberPicker } from '../../src/screens/TeamMemberPicker';

it('trims a custom role name before building its instructions', () => {
  const onAdd = jest.fn();
  const view = render(<TeamMemberPicker members={[]} onAdd={onAdd} />);

  fireEvent.press(view.getByTestId('team-add-member'));
  fireEvent.changeText(view.getByTestId('team-own-name'), '  Chef  ');
  fireEvent.press(view.getByTestId('team-own-add'));

  expect(onAdd).toHaveBeenCalledTimes(1);
  const member = onAdd.mock.calls[0][0];
  expect(member.name).toBe('Chef');
  expect(member.rolePrompt).toMatch(/^You are the Chef\. Do your part/);
  expect(member.rolePrompt).not.toContain('  Chef');
});

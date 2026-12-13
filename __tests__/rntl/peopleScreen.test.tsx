import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { PeopleScreen } from '../../src/crm/PeopleScreen';
import { useContacts } from '../../src/crm/contactStore';
import { DAY, newContact } from '../../src/crm/contacts';

beforeEach(() => useContacts.setState({ contacts: [] }));

it('adds a person, shows them due when the check-in time has passed, and logging contact clears it', () => {
  const screen = render(<PeopleScreen />);
  expect(screen.getByTestId('people-empty')).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('people-name'), 'Ada Cole');
  fireEvent.changeText(screen.getByTestId('people-role'), 'client');
  fireEvent.changeText(screen.getByTestId('people-every'), '14');
  fireEvent.press(screen.getByTestId('people-add'));
  expect(screen.getByTestId('person-Ada Cole')).toBeTruthy();
  expect(screen.queryByTestId('person-due-Ada Cole')).toBeNull();

  const aged = useContacts.getState().contacts[0];
  useContacts.setState({ contacts: [{ ...aged, createdAt: Date.now() - 20 * DAY }, { ...newContact('Zed'), createdAt: Date.now() }] });
  screen.rerender(<PeopleScreen />);
  expect(screen.getByTestId('person-due-Ada Cole').props.children).toMatch(/Added 20 days ago/);

  fireEvent.changeText(screen.getByTestId('person-note-Ada Cole'), 'sent the quote');
  fireEvent.press(screen.getByTestId('person-log-Ada Cole'));
  expect(screen.queryByTestId('person-due-Ada Cole')).toBeNull();
  expect(useContacts.getState().contacts.find((c) => c.name === 'Ada Cole')?.notes[0]).toContain('sent the quote');
});

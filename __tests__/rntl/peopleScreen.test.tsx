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

it('edits a person: the role, next step and date are saved, and a date that is not a day is refused with a reason', () => {
  const screen = render(<PeopleScreen />);
  useContacts.setState({ contacts: [newContact('Ada Cole')] });
  screen.rerender(<PeopleScreen />);

  fireEvent.changeText(screen.getByTestId('person-edit-role-Ada Cole'), 'client');
  fireEvent.changeText(screen.getByTestId('person-edit-step-Ada Cole'), 'send the quote');
  fireEvent.changeText(screen.getByTestId('person-edit-date-Ada Cole'), '24 December');
  fireEvent.press(screen.getByTestId('person-edit-save-Ada Cole'));
  expect(screen.getByTestId('person-edit-message-Ada Cole').props.children).toMatch(/YYYY-MM-DD/);
  expect(useContacts.getState().contacts[0].role).toBe('');

  fireEvent.changeText(screen.getByTestId('person-edit-date-Ada Cole'), '2026-12-24');
  fireEvent.changeText(screen.getByTestId('person-edit-every-Ada Cole'), '30');
  fireEvent.press(screen.getByTestId('person-edit-save-Ada Cole'));
  const saved = useContacts.getState().contacts[0];
  expect(saved).toMatchObject({ role: 'client', nextStep: 'send the quote', everyDays: 30 });
  expect(new Date(saved.nextDate as number).toISOString().slice(0, 10)).toBe('2026-12-24');
});

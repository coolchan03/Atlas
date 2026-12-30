/** Chat with a role, fill a template, and keep a social calendar inside the app. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TeamTab } from '../../../src/practice/TeamTab';
import { TemplateLibraryTab } from '../../../src/practice/TemplateLibraryTab';
import { keepInCalendar } from '../../../src/practice/keepInCalendar';
import { AgendaTab } from '../../../src/practice/AgendaTab';
import { usePractice } from '../../../src/practice/practiceStore';
import { BUSINESS_ROLES } from '../../../src/practice/roles';
import { FILL_TEMPLATES } from '../../../src/practice/templateLibrary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate }) }));

it('offers every business role and says what is missing when there is no model', () => {
  render(<TeamTab />);
  for (const role of BUSINESS_ROLES) expect(screen.getByTestId(`team-chat-${role.id}`)).toBeTruthy();
  expect(BUSINESS_ROLES).toHaveLength(14);
  fireEvent.press(screen.getByTestId('team-chat-cfo'));
  expect(screen.getByTestId('team-note')).toHaveTextContent('Choose or download a model first, under Models.');
});

it('fills a template and leaves unfilled boxes marked', () => {
  expect(new Set(FILL_TEMPLATES.map((t) => t.id)).size).toBe(FILL_TEMPLATES.length);
  render(<TemplateLibraryTab />);
  fireEvent.press(screen.getByTestId('template-book-plan'));
  fireEvent.changeText(screen.getByTestId('template-box-Working title'), 'Plain Books');
  const preview = screen.getByTestId('template-preview');
  expect(preview).toHaveTextContent(/Plain Books/);
  expect(preview).toHaveTextContent(/\[Who it is for\]/);
});

it('puts social posts in the in-app calendar once', () => {
  usePractice.setState({ records: undefined });
  const row = { date: '2026-03-02', platform: 'LinkedIn', hook: 'Close your books', caption: 'x' } as any;
  expect(keepInCalendar([row])).toContain('1 post put in the business calendar');
  expect(keepInCalendar([row])).toContain('already');
  render(<AgendaTab />);
  expect(screen.getByText('Content: LinkedIn: Close your books')).toBeTruthy();
});

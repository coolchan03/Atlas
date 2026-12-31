/** Chat with a role, fill a template, and keep a social calendar inside the app. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TeamTab } from '../../../src/practice/TeamTab';
import { TemplateLibraryTab } from '../../../src/practice/TemplateLibraryTab';
import { keepInCalendar } from '../../../src/practice/keepInCalendar';
import { AgendaTab } from '../../../src/practice/AgendaTab';
import { usePractice } from '../../../src/practice/practiceStore';
import { BUSINESS_ROLES } from '../../../src/practice/roles';
import { FILL_TEMPLATES, asBoxes } from '../../../src/practice/templateLibrary';
import { LettersTab } from '../../../src/letters/LettersTab';
import { PAPERS, letterSvg } from '../../../src/letters/letterSvg';
import { useBusinessDrafts } from '../../../src/practice/draftStore';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate }) }));

it('offers every business role and says what is missing when there is no model', () => {
  render(<TeamTab />);
  for (const role of BUSINESS_ROLES) expect(screen.getByTestId(`team-chat-${role.id}`)).toBeTruthy();
  expect(BUSINESS_ROLES).toHaveLength(18);
  expect(BUSINESS_ROLES.map((r) => r.name)).toEqual(expect.arrayContaining(['Legal Counsel', 'Compliance', 'Sales']));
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

it('turns an uploaded template into boxes and places words on a letter', () => {
  expect(asBoxes('Dear [Name], see [the site](https://x.test) - [ ] done')).toBe('Dear {{Name}}, see [the site](https://x.test) - [ ] done');
  render(<LettersTab />);
  fireEvent.changeText(screen.getByTestId('letter-text'), 'Hello <friend> & family');
  fireEvent.press(screen.getByTestId('letter-Down'));
  const saved = useBusinessDrafts.getState().letter!;
  expect(saved.layout.y).toBe(22);
  const { xml, cut } = letterSvg({ text: saved.text, paper: PAPERS[0], layout: saved.layout });
  expect(xml).toContain('Hello &lt;friend&gt; &amp; family');
  expect(cut).toBe(false);
});

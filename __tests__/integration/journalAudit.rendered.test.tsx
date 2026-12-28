/** Journal date navigation, draft recovery, Undo delete and earlier pages beyond 30 (audit finding 27). */
import { requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));
jest.mock('../../src/study/engine', () => ({ askShaped: jest.fn() }));

function renderJournal() {
  const rtl = requireRTL();
  const React = require('react');
  const { JournalScreen } = require('../../src/journal/JournalScreen');
  return { view: rtl.render(React.createElement(JournalScreen)), rtl };
}

const today = () => require('../../src/journal/store').dayKey();

beforeEach(async () => {
  require('../../src/journal/store').useJournal.setState({ entries: [] });
  await require('../../src/journal/journalDrafts').clearJournalDrafts();
});

it('keeps unsaved writing when switching dates and restores it when the person returns', async () => {
  const { useJournal } = require('../../src/journal/store');
  const { shiftDay } = require('../../src/journal/journalDrafts');
  const t = today();
  useJournal.setState({ entries: [
    { day: t, text: 'Saved today.', mood: 4, updatedAt: 1 },
    { day: shiftDay(t, -1), text: 'Saved yesterday.', mood: 3, updatedAt: 1 },
  ] });
  const { view, rtl } = renderJournal();
  expect(view.getByTestId('journal-next').props.accessibilityState.disabled).toBe(true);

  rtl.fireEvent.changeText(view.getByTestId('journal-text'), 'Unsaved new words');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-prev')); });
  expect(view.getByTestId('journal-day').props.children.join('')).toContain(shiftDay(t, -1));
  expect(view.getByTestId('journal-text').props.value).toBe('Saved yesterday.');
  expect(view.getByTestId('journal-next').props.accessibilityState.disabled).toBe(false);

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-next')); });
  expect(view.getByTestId('journal-text').props.value).toBe('Unsaved new words');

  // Switching by tapping an earlier page also stores the draft first.
  rtl.fireEvent.changeText(view.getByTestId('journal-text'), 'Changed again');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`journal-page-${shiftDay(t, -1)}`)); });
  expect(view.getByTestId('journal-text').props.value).toBe('Saved yesterday.');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-today')); });
  expect(view.getByTestId('journal-text').props.value).toBe('Changed again');
});

it('recovers a draft after closing and reopening the journal', async () => {
  const { useJournal } = require('../../src/journal/store');
  const t = today();
  useJournal.setState({ entries: [{ day: t, text: 'Saved today.', mood: 4, updatedAt: 1 }] });
  const first = renderJournal();
  first.rtl.fireEvent.changeText(first.view.getByTestId('journal-text'), 'Draft across a restart');
  await first.rtl.act(async () => { first.rtl.fireEvent.press(first.view.getByTestId('journal-prev')); });
  first.view.unmount();

  const second = renderJournal();
  await second.rtl.waitFor(() => expect(second.view.getByTestId('journal-text').props.value).toBe('Draft across a restart'));
  expect(second.view.getByTestId('journal-mood-4').props.accessibilityState.selected).toBe(true);
});

it('deletes a page only after the person acts and offers Undo', async () => {
  const { useJournal } = require('../../src/journal/store');
  const t = today();
  useJournal.setState({ entries: [{ day: t, text: 'Saved today.', mood: 4, updatedAt: 1 }] });
  const { view, rtl } = renderJournal();
  expect(view.queryByTestId('journal-undo')).toBeNull();

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-delete')); });
  expect(useJournal.getState().entries.some((e: { day: string }) => e.day === t)).toBe(false);
  expect(view.getByTestId('journal-text').props.value).toBe('');
  expect(view.getByTestId('journal-undo')).toBeTruthy();

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-undo')); });
  expect(useJournal.getState().entries.find((e: { day: string }) => e.day === t)).toMatchObject({ text: 'Saved today.', mood: 4 });
  expect(view.getByTestId('journal-text').props.value).toBe('Saved today.');
  expect(view.queryByTestId('journal-undo')).toBeNull();
});

it('shows earlier pages beyond 30 and lets an older entry be edited and left unsaved safely', async () => {
  const { useJournal } = require('../../src/journal/store');
  const { shiftDay } = require('../../src/journal/journalDrafts');
  const t = today();
  const entries = Array.from({ length: 35 }, (_, i) => ({ day: shiftDay(t, -(i + 1)), text: `Page ${i + 1}`, mood: 3, updatedAt: 1 }));
  useJournal.setState({ entries });
  const { view, rtl } = renderJournal();

  const oldest = shiftDay(t, -35);
  expect(view.getByTestId(`journal-page-${oldest}`)).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId(`journal-page-${oldest}`)); });
  expect(view.getByTestId('journal-text').props.value).toBe('Page 35');

  rtl.fireEvent.changeText(view.getByTestId('journal-text'), 'Edited page 35');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-prev')); });
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('journal-next')); });
  expect(view.getByTestId('journal-text').props.value).toBe('Edited page 35');
  // The saved entry was not changed by an unsaved draft.
  expect(useJournal.getState().entries.find((e: { day: string }) => e.day === oldest)?.text).toBe('Page 35');
});

/** The document tools as the person sees them: check a draft, read its history, finish a report, make review cards. Only the retrieval index is faked. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { DraftTools } from '../../../src/writing/DraftTools';
import { useDraftHistory } from '../../../src/writing/draftHistoryStore';
import { useReviewCards } from '../../../src/learning/reviewCardsStore';

jest.mock('../../../src/services/rag/retrieval', () => ({
  retrievalService: {
    search: jest.fn(async () => ({ chunks: [{ name: 'ledger.md', content: 'Revenue grew 12% in 2025 according to the ledger.' }] })),
  },
}));

const KEY = 'proj-1:doc-1';
const props = { projectId: 'proj-1', historyKey: KEY, topic: 'Q3 notes' };

beforeEach(() => {
  useDraftHistory.setState({ versions: {} });
  useReviewCards.setState({ cards: {} });
});

test('check draft flags a banned word and a claim the project does not support', async () => {
  const screen = render(<DraftTools {...props} text={'Our robust plan will leverage the ledger. Revenue grew 40% in 2025.'} />);
  fireEvent.press(screen.getByTestId('draft-open-check'));
  fireEvent.press(screen.getByTestId('draft-check-run'));
  await screen.findByTestId('draft-check-summary');
  expect(screen.getByTestId('style-finding-0').props.children).toBe('Line 1: "robust"');
  expect(screen.getByTestId('style-finding-1').props.children).toBe('Line 1: "leverage"');
  expect(screen.getByTestId('draft-check-summary').props.children).toMatch(/2 style issues/);
});

test('history lists saved versions and shows what changed between two of them', () => {
  useDraftHistory.getState().saveVersion(KEY, 'Plan one.\nBudget: 500.');
  useDraftHistory.getState().saveVersion(KEY, 'Plan one.\nBudget: 650.');
  const screen = render(<DraftTools {...props} text="" />);
  fireEvent.press(screen.getByTestId('draft-open-history'));
  expect(screen.getByTestId('version-2')).toBeTruthy();
  expect(screen.getByTestId('diff-line-0').props.children).toBe('  Plan one.');
  expect(screen.getByTestId('diff-line-1').props.children).toBe('- Budget: 500.');
  expect(screen.getByTestId('diff-line-2').props.children).toBe('+ Budget: 650.');
});

test('a report cannot be finished while a figure does not match its source cells', () => {
  const screen = render(<DraftTools {...props} text="" />);
  fireEvent.press(screen.getByTestId('draft-open-report'));
  fireEvent.changeText(screen.getByTestId('report-input'), 'Revenue Q3 | 1300 | sales!B2, sales!B3\nsales!B2 = 800\nsales!B3 = 450');
  expect(screen.getByTestId('report-flag-fig-1').props.children).toBe('Revenue Q3: the sources give 1250, not the number shown');
  expect(screen.getByTestId('report-finish').props.accessibilityState.disabled).toBe(true);

  fireEvent.changeText(screen.getByTestId('report-input'), 'Revenue Q3 | 1250 | sales!B2, sales!B3\nsales!B2 = 800\nsales!B3 = 450');
  expect(screen.queryByTestId('report-flag-fig-1')).toBeNull();
  fireEvent.press(screen.getByTestId('report-finish'));
  expect(screen.getByTestId('report-finished')).toBeTruthy();
});

test('make cards from a reading, then grade a card; the grade is kept', () => {
  const reading = 'Photosynthesis turns light energy into chemical energy stored in glucose.';
  const screen = render(<DraftTools {...props} text={reading} />);
  fireEvent.press(screen.getByTestId('draft-open-cards'));
  fireEvent.press(screen.getByTestId('cards-make'));
  expect(screen.getByTestId('cards-status').props.children).toBe('1 new card from this reading.');

  const [card] = useReviewCards.getState().cards[KEY];
  expect(card.answer).toBe('Photosynthesis');
  fireEvent.press(screen.getByTestId(`card-show-${card.id}`));
  expect(screen.getByTestId(`card-answer-${card.id}`).props.children).toBe('Photosynthesis');
  fireEvent.press(screen.getByTestId(`card-grade-correct-${card.id}`));
  expect(useReviewCards.getState().cards[KEY][0].grades).toEqual(['correct']);
  expect(screen.getByText('Reviewed 1 time')).toBeTruthy();
});

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LiteratureReviewScreen, reviewExport } from '../../src/study/LiteratureReviewScreen';
import { cleanPaper, useLiteratureReviews } from '../../src/study/literatureStore';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

beforeEach(() => useLiteratureReviews.setState({ reviews: [] }));

it('checks a typed paper', () => {
  expect(cleanPaper({ author: 'Lee, J.' }, 'p')).toBe('A paper needs its title.');
  expect(cleanPaper({ title: 'Sleep', year: 'last year' }, 'p')).toBe('Give the year as four digits, like 2021.');
  expect(cleanPaper({ title: '  Sleep  and recall ', year: '2021' }, 'p')).toMatchObject({ id: 'p', title: 'Sleep and recall', year: '2021' });
});

it('adds a review and a paper, shows what is missing, and builds the shared text', () => {
  const screen = render(<LiteratureReviewScreen />);
  fireEvent.changeText(screen.getByTestId('literature-new-name'), 'Sleep and memory');
  fireEvent.press(screen.getByTestId('literature-new'));
  const review = useLiteratureReviews.getState().reviews[0];
  fireEvent.press(screen.getByTestId(`literature-review-${review.id}`));
  fireEvent.press(screen.getByTestId('literature-add-paper'));
  fireEvent.changeText(screen.getByTestId('literature-field-title'), 'Sleep and recall');
  fireEvent.changeText(screen.getByTestId('literature-field-author'), 'Lee, J.');
  fireEvent.changeText(screen.getByTestId('literature-field-year'), '2021');
  fireEvent.changeText(screen.getByTestId('literature-field-findings'), 'Recall rose after a full night.');
  fireEvent.press(screen.getByTestId('literature-save-paper'));
  const papers = useLiteratureReviews.getState().reviews[0].papers;
  expect(papers).toHaveLength(1);
  expect(screen.getByText(/Still missing: question, method, sample, limitations/)).toBeTruthy();
  const shared = reviewExport('Sleep and memory', papers);
  expect(shared).toContain('| Source | Research question |');
  expect(shared).toContain('Lee, J. (2021). Sleep and recall.');
});

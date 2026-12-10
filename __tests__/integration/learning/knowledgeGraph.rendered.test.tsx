import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { KnowledgeGraphSection } from '../../../src/screens/learningReliability/KnowledgeGraphSection';
import { claimCard } from '../../../src/learning/knowledgeCards';
import { useKnowledgeReviewPrefs } from '../../../src/learning/knowledgeReviewPrefs';

it('shows real related claims and opens the underlying record, without promoting a candidate', () => {
  useKnowledgeReviewPrefs.setState({ days: 0 });
  const card = claimCard({id:'a',text:'Lease liability measurement',topic:'Tax',status:'candidate'})!;
  const second = claimCard({id:'b',text:'Lease liability discount rate',topic:'Tax',status:'verified',evidenceCount:1})!;
  const review = jest.fn();
  const view = render(<KnowledgeGraphSection cards={[card, second]} onReview={review} />);
  fireEvent.press(view.getByTestId('learning-review-days-90'));
  expect(useKnowledgeReviewPrefs.getState().days).toBe(90);
  fireEvent.press(view.getByTestId('learning-graph-toggle'));
  fireEvent.press(view.getByTestId('learning-graph-node-claim:a'));
  expect(view.getByText(/Shared: lease, liability/)).toBeTruthy();
  fireEvent.press(view.getByTestId('learning-graph-review'));
  expect(review).toHaveBeenCalledWith('a');
  expect(card.status).toBe('candidate');
  useKnowledgeReviewPrefs.setState({ days: 0 });
});

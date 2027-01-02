/** Knowledge graph controls: labelled toggle, expanded state and 48 dp tap targets. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { KnowledgeGraphSection } from '../../../src/screens/learningReliability/KnowledgeGraphSection';
import { claimCard } from '../../../src/learning/knowledgeCards';
import { useKnowledgeReviewPrefs } from '../../../src/learning/knowledgeReviewPrefs';

it('gives the graph toggle and its actions clear labels and 48 dp targets', () => {
  useKnowledgeReviewPrefs.setState({ days: 0 });
  const card = claimCard({ id: 'a', text: 'Lease liability measurement', topic: 'Tax', status: 'candidate' })!;
  const view = render(<KnowledgeGraphSection cards={[card]} onReview={jest.fn()} />);

  const toggle = view.getByTestId('learning-graph-toggle');
  expect(toggle.props.accessibilityLabel).toBe('Show knowledge graph');
  expect(StyleSheet.flatten(toggle.props.style).minHeight).toBeGreaterThanOrEqual(48);
  fireEvent.press(toggle);
  expect(view.getByTestId('learning-graph-toggle').props.accessibilityState.expanded).toBe(true);
  expect(view.getByTestId('learning-graph-toggle').props.accessibilityLabel).toBe('Hide knowledge graph');

  fireEvent.press(view.getByTestId('learning-graph-node-claim:a'));
  const review = view.getByTestId('learning-graph-review');
  expect(StyleSheet.flatten(review.props.style).minHeight).toBeGreaterThanOrEqual(48);
  useKnowledgeReviewPrefs.setState({ days: 0 });
});

/**
 * A reply shows the lessons it was written with as chips. Tapping a chip shows the lesson text it came from.
 * A lesson with nothing saved says so instead of showing an empty box.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { LessonChips } from '../../../src/components/LessonChips';
import { useLearningStore } from '../../../src/learning/store';
import { NO_AGENT } from '../../../src/learning/agents';

beforeEach(() => useLearningStore.setState({
  state: { [NO_AGENT]: { lessons: 'Always give the page number with a quote.' } } as any,
}));

it('tapping the General lesson chip shows the lesson text the reply used', () => {
  const view = render(<LessonChips names={['General']} />);
  expect(view.queryByTestId('lesson-detail')).toBeNull();
  fireEvent.press(view.getByTestId('lesson-chip-General'));
  expect(view.getByTestId('lesson-detail').props.children).toBe('Always give the page number with a quote.');
});

it('says so when the lesson has no saved text', () => {
  const view = render(<LessonChips names={['A Tax Expert']} />);
  fireEvent.press(view.getByTestId('lesson-chip-A Tax Expert'));
  expect(view.getByTestId('lesson-detail').props.children).toBe('No lesson text is saved for this yet.');
});

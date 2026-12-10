/** Learning path as the person sees it: name a goal and weeks, press Make path, read the week plan and checkpoints. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { LearningPathSection } from '../../../src/study/LearningPathSection';

test('a goal and a week count make a week-by-week path with checkpoints', () => {
  const screen = render(<LearningPathSection />);

  fireEvent.changeText(screen.getByTestId('path-goal'), 'read a balance sheet');
  fireEvent.changeText(screen.getByTestId('path-weeks'), '4');
  fireEvent.press(screen.getByTestId('path-make'));

  expect(screen.getByTestId('path-week-1').props.children).toBe('Week 1: Foundations: read a balance sheet (3 h)');
  expect(screen.getByTestId('path-week-4').props.children).toBe('Week 4: Review and recall: read a balance sheet (3 h)');
  expect(screen.getByText('Week 4: explain what you learned for "read a balance sheet" without notes')).toBeTruthy();
});

test('a path needs at least one week', () => {
  const screen = render(<LearningPathSection />);
  fireEvent.changeText(screen.getByTestId('path-goal'), 'count cash');
  fireEvent.changeText(screen.getByTestId('path-weeks'), '0');
  fireEvent.press(screen.getByTestId('path-make'));
  expect(screen.getByTestId('path-error').props.children).toBe('A path needs at least one week.');
});

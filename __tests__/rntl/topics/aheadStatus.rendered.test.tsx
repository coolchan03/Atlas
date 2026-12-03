import React from 'react';
import { render } from '@testing-library/react-native';
import { AheadStatus } from '../../../src/topics/AheadStatus';
import { usePrepare } from '../../../src/topics/prepare';
import type { Course } from '../../../src/topics/store';

const course = {
  id: 'c1', title: 'CPA review', progress: {}, content: {},
  squares: [{ key: 's1', format: 'lesson', title: 'Revenue recognition', focus: '', unit: 'FAR' }],
} as unknown as Course;

beforeEach(() => usePrepare.setState({ courseId: 'c1', working: '', ready: 0, total: 0, error: '', paused: false }));

test('while a lesson is written, the status says which one and how many of the window are ready', () => {
  usePrepare.setState({ working: 's1', ready: 3, total: 20 });
  const { getByTestId } = render(<AheadStatus course={course} />);
  expect(getByTestId('course-ahead-status').props.children).toMatch(/Writing ".*Revenue recognition.*"\. 3 of 20 lessons ahead are ready\./);
});

test('while the writer waits for a lesson you are opening, it says it is paused', () => {
  usePrepare.setState({ working: '', paused: true, ready: 5, total: 20 });
  const { getByTestId } = render(<AheadStatus course={course} />);
  expect(getByTestId('course-ahead-status').props.children).toBe('Paused while you open a lesson. 5 of 20 lessons ahead are ready.');
});

test('a finished window says so, and shows the real size, not the setting', () => {
  usePrepare.setState({ working: '', paused: false, ready: 4, total: 4 });
  const { getByTestId } = render(<AheadStatus course={course} />);
  expect(getByTestId('course-ahead-status').props.children).toBe('All 4 lessons ahead are ready.');
});

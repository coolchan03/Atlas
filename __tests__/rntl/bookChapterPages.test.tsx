import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { CoverageFold } from '../../src/topics/BoardExtras';

const course: any = {
  id: 'c1', bookChapters: [{ doc: 'A.pdf', number: 2, title: 'Leases', firstPage: 12, lastPage: 30 }],
  squares: [{ key: 'l1', unit: 'Leases', format: 'lesson', title: 'x', focus: 'x' }], content: {}, progress: {},
};

it('shows each chapter of a book with the pages it runs over', () => {
  const { getByTestId, getByText } = render(<CoverageFold course={course} />);
  fireEvent.press(getByTestId('course-coverage-toggle'));
  expect(getByText(/Leases \(chapter 2\), pp\. 12-30/)).toBeTruthy();
});

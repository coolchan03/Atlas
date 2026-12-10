import React from 'react';
import { render } from '@testing-library/react-native';
import { SquareView } from '../../src/topics/SquareViews';

const content: any = {
  kind: 'quiz',
  questions: [{ q: 'Under a lease, who owns the asset during the term?', options: ['The lessor', 'The lessee'], answer: 0, why: 'The lessor keeps title.' }],
};

it('lists the page a defined term in a question comes from', () => {
  const terms = [{ doc: 'FAR.pdf', term: 'lease', kind: 'defined' as const, pages: [12, 30] }];
  const { getByTestId } = render(<SquareView content={content} onDone={jest.fn()} terms={terms} />);
  expect(getByTestId('quiz-pages').props.children).toBe('lease is in FAR on p. 12, p. 30');
});

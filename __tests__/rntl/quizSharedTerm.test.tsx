import React from 'react';
import { render } from '@testing-library/react-native';
import { SquareView } from '../../src/topics/SquareViews';

const content: any = {
  kind: 'quiz',
  questions: [{ q: 'Under a lease, who owns the asset during the term?', options: ['The lessor', 'The lessee'], answer: 0, why: 'The lessor keeps title.' }],
};

it('says which other book also defines a term the question is on', () => {
  const terms = [
    { doc: 'FAR.pdf', term: 'lease', kind: 'defined' as const, pages: [12] },
    { doc: 'Audit.pdf', term: 'Lease', kind: 'defined' as const, pages: [88] },
  ];
  const { getAllByTestId } = render(<SquareView content={content} onDone={jest.fn()} terms={terms} />);
  expect(getAllByTestId('quiz-also-in').map((n) => n.props.children)).toEqual(['also in Audit', 'also in FAR']);
});

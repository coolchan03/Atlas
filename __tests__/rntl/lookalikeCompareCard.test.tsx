import React from 'react';
import { render } from '@testing-library/react-native';
import { LookalikeCompareCard, EXPERT_LINE } from '../../src/components/LookalikeCompareCard';

it('shows the identified item beside its look-alikes with the expert line', () => {
  const view = render(
    <LookalikeCompareCard
      identifiedName="Chanterelle"
      lookalikes={[{ name: 'Jack-o-lantern', difference: 'Gills run down the stem and the flesh is orange' }]}
    />,
  );
  expect(view.getByText('Chanterelle')).toBeTruthy();
  expect(view.getByText('Jack-o-lantern')).toBeTruthy();
  expect(view.getByText('Gills run down the stem and the flesh is orange')).toBeTruthy();
  expect(view.getByText(EXPERT_LINE)).toBeTruthy();
  expect(view.getByTestId('lookalike-warning')).toBeTruthy();
});

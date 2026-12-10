import React from 'react';
import { render } from '@testing-library/react-native';
import { LookalikeCompareCard } from '../../src/components/LookalikeCompareCard';
import { MUSHROOM_WARNING } from '../../src/utils/forageSafety';

it('shows the mushroom warning for a mushroom entry and never a safe-to-eat verdict', () => {
  const view = render(
    <LookalikeCompareCard
      identifiedName="chanterelle mushroom"
      lookalikes={[{ name: 'jack-o-lantern mushroom', difference: 'Gills run down the stem and glow faintly.' }]}
    />,
  );
  expect(view.getByTestId('lookalike-warning').props.children).toBe(MUSHROOM_WARNING);
  expect(view.queryByText(/safe to eat/i)).toBeNull();
});

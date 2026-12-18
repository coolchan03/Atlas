/**
 * On a wide window the Home cards fill the shorter of two columns, so one column does not run far past the other.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { TileGrid } from '../../../src/components/TileGrid';

function textsIn(node: any): string[] {
  if (!node) return [];
  if (typeof node === 'string') return [node];
  const kids = Array.isArray(node.children) ? node.children : [];
  return kids.flatMap((k: any) => textsIn(k));
}

it('puts each card in the shorter column once the heights are measured', () => {
  const labels = ['tall', 'small one', 'small two', 'small three'];
  const heights = [300, 100, 100, 100];
  const { toJSON } = render(
    <TileGrid wide>
      {labels.map((l) => <Text key={l}>{l}</Text>)}
    </TileGrid>,
  );
  labels.forEach((label, i) => {
    fireEvent(screen.getByText(label).parent!, 'layout', { nativeEvent: { layout: { height: heights[i] } } });
  });
  const root: any = toJSON();
  const columns = root.children; // the row holds the two columns
  const [first, second] = columns.map((col: any) => textsIn(col).join(','));
  expect(first).toBe('tall');
  expect(second).toBe('small one,small two,small three');
});

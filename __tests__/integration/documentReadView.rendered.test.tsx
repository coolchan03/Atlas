import React from 'react';
import { Image, Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { DocumentReadView } from '../../src/components/DocumentReadView';

it('shows a formatted preview without opening links or fetching images', () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  try {
    const screen = render(<DocumentReadView text={'# Notebook\n\n[Source](https://example.com)\n\n![External](https://example.com/pixel.png)'} />);
    fireEvent.press(screen.getByTestId('document-preview-format'));
    expect(screen.getByText('Notebook')).toBeTruthy();
    expect(screen.getByText(/Image omitted/)).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(Image)).toHaveLength(0);
    fireEvent.press(screen.getByText('Source'));
    expect(open).not.toHaveBeenCalled();
  } finally { open.mockRestore(); }
});
it('allows the complete text to be read one page at a time', () => {
  const screen = render(<DocumentReadView text={`${'a'.repeat(12000)}Final page`} />);
  fireEvent.press(screen.getByTestId('document-preview-next'));
  expect(screen.getByText('Final page')).toBeTruthy();
  expect(screen.getByText('2 / 2')).toBeTruthy();
});

/** Tapping a document source opens the document at the passage the answer quoted. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

it('tapping a document source opens its passage', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { CitationChips } = require('../../src/components/CitationChips');
  const { DocumentReadView } = require('../../src/components/DocumentReadView');
  const { navigationRef } = require('../../src/utils/navigationRef');
  const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  const quote = 'Returns are due April 15.';
  const text = `${'Filler paragraph about record keeping. '.repeat(400)}\n\n${quote}\n\nThe end.`;
  const cites = [{ title: 'tax-guide.pdf', quote, verified: true, file: { path: '/docs/tax-guide.pdf', name: 'tax-guide.pdf', size: 900 } }];
  const chips = rtl.render(React.createElement(CitationChips, { cites }));
  rtl.fireEvent.press(chips.getByTestId('chip-0'));
  rtl.fireEvent.press(chips.getByTestId('chip-open-document'));
  expect(navigate).toHaveBeenCalledWith('DocumentPreview', expect.objectContaining({ filePath: '/docs/tax-guide.pdf', quote }));
  const opened = navigate.mock.calls[0][1] as { quote: string };
  navigate.mockRestore();

  const reader = rtl.render(React.createElement(DocumentReadView, { text, focus: opened.quote }));
  expect(reader.getByTestId('passage-notice').props.children).toMatch(/Showing the passage the answer quoted, on page 2 of 2/);
  expect(reader.getByText(/Returns are due April 15/)).toBeTruthy();
});

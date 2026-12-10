/**
 * A reply whose stated sum is wrong shows a warning under it, with the recomputed figure. A right sum shows nothing.
 * Fakes only the native boundary (installNativeBoundary); the message component is the real one.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('warns under a reply with a wrong total and stays quiet for a right one', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ChatMessage } = require('../../../src/components/ChatMessage');
  const { createAssistantMessage } = require('../../utils/factories');

  const wrong = rtl.render(React.createElement(ChatMessage, { message: createAssistantMessage('Lunch: 12 + 30 = 45 dollars in total.') }));
  expect(wrong.getByTestId('number-recheck-warning')).toBeTruthy();
  expect(wrong.getByText(/Recomputed: 12 \+ 30 = 42, not 45/)).toBeTruthy();
  wrong.unmount();

  const right = rtl.render(React.createElement(ChatMessage, { message: createAssistantMessage('Lunch: 12 + 30 = 42 dollars in total.') }));
  expect(right.queryByTestId('number-recheck-warning')).toBeNull();
});

/** Saved records are treated as outside text, only the chat moves the screen, and headings and charts say all there is. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

installNativeBoundary({ fs: true });
const React = require('react');
const { render, fireEvent, cleanup } = requireRTL();

afterEach(cleanup);

it('treats saved records as outside text and lets only the chat move the screen', () => {
  const { isUntrustedResultTool } = require('../../src/services/tools/untrustedContent');
  const { helperToolIds } = require('../../src/agents/delegateTask');
  const { sharedPermission } = require('../../src/services/shared/permission');
  expect(isUntrustedResultTool('read_screen_records')).toBe(true);
  expect(helperToolIds(['open_screen', 'web_search'])).toEqual(['web_search']);
  expect(sharedPermission({ tool: 'open_screen', path: 'chat' }).allowed).toBe(true);
  expect(sharedPermission({ tool: 'open_screen', path: 'team' }).allowed).toBe(false);
  expect(sharedPermission({ tool: 'open_screen', path: 'schedule', unattended: true }).allowed).toBe(false);
});

it('carries a timeline into a question, and does not draw a missing number as zero', () => {
  const { parseChart } = require('../../src/study/chart');
  const { chartForAsk } = require('../../src/phone/askAbout');
  const timeline = parseChart(JSON.stringify({ type: 'timeline', title: 'Year', events: [{ date: '2026-04-15', label: 'Returns due' }, { date: '2026-06-01', label: 'Review' }] })).chart;
  expect(chartForAsk(timeline)).toContain('| 2026-04-15 | Returns due |');
  expect(parseChart(JSON.stringify({ type: 'bar', labels: ['a', 'b'], values: [1, null] })).chart).toBeUndefined();
});

it('says how many chats matched when only some are listed', () => {
  const { useChatStore } = require('../../src/stores');
  useChatStore.setState({ conversations: Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, title: `Invoice ${i}`, modelId: 'm', messages: [], createdAt: '2026-01-01', updatedAt: '2026-01-01' })) });
  const { SearchScreen } = require('../../src/search/SearchScreen');
  const ui = render(React.createElement(SearchScreen));
  fireEvent.changeText(ui.getByTestId('search-input'), 'invoice');
  expect(ui.getByTestId('search-heading-chat')).toHaveTextContent('Chats (18 of 20)');
});

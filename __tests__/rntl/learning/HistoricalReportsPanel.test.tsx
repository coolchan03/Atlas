import { installRealSqlite } from '../../harness/sqliteFake';

// The harness resets the module registry, so it runs first and everything else is loaded after it, once.
installRealSqlite();
const React = require('react');
const { fireEvent, render, waitFor } = require('@testing-library/react-native');
const { HistoricalReportsPanel } = require('../../../src/screens/learningReliability/HistoricalReportsPanel');
const { learningKnowledgeDb: db } = require('../../../src/learning/knowledgeDb');

const SUBJECT = 'subject-history';
const report = (n: number) => ({ id: `rep-${n}`, q: n === 0 ? 'The oldest question about boiling water' : `Question number ${n}`, text: 'Answer text.', sources: '', at: 1_700_000_000_000 + n * 1000, status: 'pass' as const, score: 8 });

it('an older archived report is reachable by browsing to the next page', async () => {
  for (let n = 0; n < 25; n++) db.archiveReport(SUBJECT, report(n));
  const { getByTestId, getByText, queryByText } = render(React.createElement(HistoricalReportsPanel, { subjectId: SUBJECT, revision: 25, running: false }));
  fireEvent.press(getByTestId('history-archive-toggle'));
  await waitFor(() => expect(getByText('1-20 of 25 reports')).toBeTruthy());
  expect(queryByText('The oldest question about boiling water')).toBeNull();
  fireEvent.press(getByText('Next'));
  await waitFor(() => expect(getByText('21-25 of 25 reports')).toBeTruthy());
  expect(getByText('The oldest question about boiling water')).toBeTruthy();
});

it('offers a retry when loading the archive fails', async () => {
  const subject = 'subject-history-retry';
  db.archiveReport(subject, { ...report(0), id: 'rep-retry' });
  const spy = jest.spyOn(db, 'reportCount').mockImplementationOnce(() => { throw new Error('database is busy'); });
  const { getByTestId, getByText, unmount } = render(React.createElement(HistoricalReportsPanel, { subjectId: subject, revision: 1, running: false }));
  fireEvent.press(getByTestId('history-archive-toggle'));
  await waitFor(() => expect(getByText(/database is busy/)).toBeTruthy());
  fireEvent.press(getByText('Try again'));
  await waitFor(() => expect(getByText('1-1 of 1 reports')).toBeTruthy());
  spy.mockRestore();
  unmount();
});

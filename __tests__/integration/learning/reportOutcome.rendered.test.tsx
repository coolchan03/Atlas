/** Report outcome feedback: labelled note and one recorded answer per report. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

const mockRecord = jest.fn<boolean, unknown[]>(() => true);
jest.mock('../../../src/learning/reportOutcome', () => ({
  recordReportOutcome: (...args: unknown[]) => mockRecord(...args),
}));

import { ReportOutcome } from '../../../src/screens/learningReliability/ReportOutcome';

beforeEach(() => { mockRecord.mockReset(); mockRecord.mockReturnValue(true); });

it('records the outcome once and disables both answers while it saves', () => {
  const report = { id: 'r1', status: 'pass' } as any;
  const view = render(<ReportOutcome agentId="agent-1" topic="Water" report={report} />);

  const input = view.getByTestId('report-outcome-note-r1');
  expect(input.props.accessibilityLabel).toBe('What happened when you used this report');
  fireEvent.changeText(input, 'It helped on the trip.');
  const worked = view.getByTestId('report-worked-r1');
  fireEvent.press(worked);

  expect(mockRecord).toHaveBeenCalledTimes(1);
  expect(mockRecord).toHaveBeenCalledWith('agent-1', 'r1', { topic: 'Water', worked: true, note: 'It helped on the trip.' });
  expect(view.getByTestId('report-worked-r1').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
  fireEvent.press(view.getByTestId('report-failed-r1'));
  expect(mockRecord).toHaveBeenCalledTimes(1);
});

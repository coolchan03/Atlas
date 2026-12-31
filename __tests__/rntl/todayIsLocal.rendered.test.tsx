/** "Today" is the day where the person is. In the evening in the Americas it is already tomorrow in London. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { BusinessReportsPanel } from '../../src/accounting/BusinessReportsPanel';

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

/** Jest cannot change time zone mid-run, so the local calendar getters are set eight hours behind London. */
function eightHoursWest(): void {
  for (const [local, utc] of [['getFullYear', 'getUTCFullYear'], ['getMonth', 'getUTCMonth'], ['getDate', 'getUTCDate']] as const) {
    jest.spyOn(Date.prototype, local).mockImplementation(function shifted(this: Date) { return new Date(this.getTime() - 8 * 3600000)[utc](); });
  }
}

it('starts the report on the person’s own date and year, late on New Year’s Eve', () => {
  jest.useFakeTimers();
  eightHoursWest();
  jest.setSystemTime(new Date('2027-01-01T05:00:00Z')); // 9 pm on 31 December in Los Angeles
  const view = render(<BusinessReportsPanel companyId="c" book={{ accounts: [], transactions: [] } as never} data={{ rates: [], invoices: [], bills: [] } as never} disabled={false} />);
  const values = view.UNSAFE_root.findAll((node) => typeof node.props.value === 'string').map((node) => node.props.value);
  expect(values).toContain('2026-12-31');
  expect(values).toContain('2026-01-01');
  expect(values).not.toContain('2027-01-01');
});

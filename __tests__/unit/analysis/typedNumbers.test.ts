/** People type "1,200". The science tools must read that as twelve hundred, not refuse it or read it as 1. */
import { runMethod } from '../../../src/analysis';

it('reads comma thousands in the unit converter', () => {
  const out = runMethod('units', { value: '1,200', from: 'm', to: 'km' });
  expect(JSON.stringify(out)).toContain('1200 m is the same as 1.2 km');
});

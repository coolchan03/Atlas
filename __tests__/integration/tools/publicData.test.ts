/** The public data tool asks the chosen service and hands back a short readable answer, or says plainly why it cannot. */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { PUBLIC_DATA_SOURCES } from '../../../src/services/tools/publicData';

const reply = (body: unknown, status = 200) => jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: status === 200, status, json: async () => body } as Response);
const run = (args: Record<string, unknown>) => executeToolCall({ id: 't', name: 'public_data', arguments: args });

afterEach(() => jest.restoreAllMocks());

it('converts money with the live rate', async () => {
  const fetched = reply({ amount: 100, base: 'USD', date: '2026-12-30', rates: { EUR: 94.37 } });
  const out = await run({ source: 'exchange_rate', query: '100 usd to eur' });
  expect(String(fetched.mock.calls[0][0])).toBe('https://api.frankfurter.app/latest?amount=100&from=USD&to=EUR');
  expect(out.content).toContain('100 USD = 94.37 EUR (2026-12-30)');
});

it('lists public holidays for the country and year asked for', async () => {
  const fetched = reply([{ date: '2027-01-01', name: "New Year's Day" }]);
  const out = await run({ source: 'public_holidays', query: 'US 2027' });
  expect(String(fetched.mock.calls[0][0])).toBe('https://date.nager.at/api/v3/PublicHolidays/2027/US');
  expect(out.content).toContain("2027-01-01 New Year's Day");
});

it('says why when the service refuses or the source is unknown', async () => {
  reply({}, 503);
  expect((await run({ source: 'dictionary', query: 'ledger' })).error).toContain('status 503');
  expect((await run({ source: 'nothing', query: 'x' })).error).toContain('Choose a source');
});

it('offers at least fifteen services, each with a unique name and a secure address', () => {
  expect(PUBLIC_DATA_SOURCES.length).toBeGreaterThanOrEqual(15);
  expect(new Set(PUBLIC_DATA_SOURCES.map((s) => s.id)).size).toBe(PUBLIC_DATA_SOURCES.length);
  for (const source of PUBLIC_DATA_SOURCES) expect(source.url('US 2027 usd eur')).toMatch(/^https:\/\//);
});

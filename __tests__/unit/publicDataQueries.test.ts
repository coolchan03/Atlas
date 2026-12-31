/** The public data tool reads the country and the currencies from plain words. Only the network is faked. */
import { runPublicData } from '../../src/services/tools/publicData';

const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  global.fetch = jest.fn(async (url: string) => { asked.push(url); return { ok: true, status: 200, json: async () => (url.includes('frankfurter') ? { rates: {} } : []) }; }) as unknown as typeof fetch;
});

it('asks about the country and the currencies that were named', async () => {
  await runPublicData({ source: 'economy', query: 'France inflation' });
  await runPublicData({ source: 'economy', query: 'unemployment rate in the United Kingdom' });
  await runPublicData({ source: 'public_holidays', query: 'public holidays 2027' });
  await runPublicData({ source: 'exchange_rate', query: 'how much is 100 USD in EUR' });
  expect(asked[0]).toContain('/country/FR/');
  expect(asked[1]).toContain('/country/GB/');
  expect(asked[2]).toContain('/2027/US');
  expect(asked[3]).toContain('amount=100&from=USD&to=EUR');
  await runPublicData({ source: 'economy', query: 'UNEMPLOYMENT IN FRANCE' });
  await runPublicData({ source: 'economy', query: 'show us FR inflation' });
  await runPublicData({ source: 'economy', query: 'north korea population' });
  expect(asked.slice(4).map((url) => /country\/(\w\w)\//.exec(url)?.[1])).toEqual(['FR', 'FR', 'KP']);
});

it('says so rather than answering about another country', async () => {
  await expect(runPublicData({ source: 'economy', query: 'Ruritania inflation' })).rejects.toThrow(/ruritania/);
  expect(asked).toHaveLength(0);
});

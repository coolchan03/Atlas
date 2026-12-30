/** A server that never answers must not leave a tool waiting. Only the network is faked. */
import { fetchPublicUrl } from '../../../src/services/tools/urlSafety';
import { getRepo } from '../../../src/services/github/githubApi';

/** A request that only ends when it is aborted, as a stalled server does. */
const stalled = (seen: string[]) => ((url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
  seen.push(url);
  init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
})) as unknown as typeof fetch;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('gives up on a page, and on the address lookup before it', async () => {
  const seen: string[] = [];
  const result = fetchPublicUrl('https://example.com/a', {}, { fetchImpl: stalled(seen) }).catch((e: Error) => e.message);
  await jest.advanceTimersByTimeAsync(40_000);
  expect(await result).toBe('The server did not answer within 30 seconds.');
  expect(seen[0]).toContain('cloudflare-dns.com');
  expect(seen).toContain('https://example.com/a');
});

it('does not fetch a page after the caller cancelled during the address lookup', async () => {
  const seen: string[] = [];
  const controller = new AbortController();
  const result = fetchPublicUrl('https://example.com/a', { signal: controller.signal }, { fetchImpl: stalled(seen) }).catch(() => 'stopped');
  controller.abort();
  await jest.advanceTimersByTimeAsync(1);
  expect(await result).toBe('stopped');
  expect(seen).not.toContain('https://example.com/a');
});

it('gives up on GitHub', async () => {
  const real = global.fetch;
  global.fetch = stalled([]);
  try {
    const result = getRepo({ token: 't', owner: 'o', repo: 'r' }).catch((e: Error) => e.message);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(await result).toBe('The server did not answer within 30 seconds.');
  } finally { global.fetch = real; }
});

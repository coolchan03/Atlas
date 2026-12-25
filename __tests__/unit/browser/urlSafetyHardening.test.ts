const SCRIPT_URL = ['java', 'script:alert(1)'].join('');

import {
  checkUrlSafety, fetchPublicUrl, hostOf, isAllowedBrowserNavigation, isBlockedAddress, isBlockedUrl,
  isSameOrigin, originOf, resolveRedirectUrl, validatePublicUrl,
} from '../../../src/services/tools/urlSafety';

function fakeResponse(data: { status?: number; url?: string; location?: string | null; json?: unknown }): Response {
  const status = data.status ?? 200;
  return {
    status,
    ok: status >= 200 && status < 300,
    url: data.url ?? '',
    headers: { get: (name: string) => (name.toLowerCase() === 'location' ? data.location ?? null : null) },
    json: async () => data.json ?? {},
    text: async () => '',
  } as unknown as Response;
}

function dohJson(answer: Array<{ type: number; data: string }>): Response {
  return fakeResponse({ status: 200, json: { Answer: answer } });
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function httpFetch(privateNames: string[], routes: Record<string, Handler>, calls: string[]): typeof fetch {
  const fn = async (input: unknown, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('https://cloudflare-dns.com/dns-query')) {
      const parsed = new URL(url);
      const name = parsed.searchParams.get('name') ?? '';
      const type = parsed.searchParams.get('type');
      if (type === 'A') return dohJson([{ type: 1, data: privateNames.includes(name) ? '10.0.0.5' : '93.184.216.34' }]);
      return dohJson([]);
    }
    const handler = routes[url];
    if (handler) return handler(url, init);
    return fakeResponse({ status: 200, url });
  };
  return fn as unknown as typeof fetch;
}

describe('URL safety hardening (D04)', () => {
  it('blocks more reserved IPv4/IPv6 forms and percent-encoded hosts', () => {
    for (const url of [
      'http://[0:0:0:0:0:0:0:1]/', 'http://[::1]/', 'http://[fc00::1]/', 'http://[fd12:3456::1]/', 'http://[fe80::1]/',
      'http://[fec0::1]/', 'http://[ff02::1]/', 'http://[64:ff9b::7f00:1]/', 'http://[2002:7f00:1::]/', 'http://[2001:0:1::1]/',
      'http://[2001:db8::1]/', 'http://192.0.2.5/', 'http://198.51.100.4/', 'http://203.0.113.9/', 'http://192.88.99.1/',
      'http://127%2e0%2e0%2e1/', 'http://192%2E168%2E1%2E1/', 'http://[::ffff:10.0.0.1]/',
    ]) {
      expect(isBlockedUrl(url)).toBe(true);
    }
    for (const url of ['https://example.com/', 'http://[2606:4700::1111]/', 'https://172.32.0.1/', 'https://8.8.8.8/']) {
      expect(isBlockedUrl(url)).toBe(false);
    }
    expect(hostOf('http://127%2e0%2e0%2e1/')).toBe('127.0.0.1');
    expect(isBlockedAddress('10.0.0.1')).toBe(true);
    expect(isBlockedAddress('93.184.216.34')).toBe(false);
    expect(isBlockedAddress('::1')).toBe(true);
    expect(isBlockedAddress('2606:4700::1111')).toBe(false);
    expect(isBlockedAddress('not-an-ip')).toBe(true);
  });

  it('validates web schemes and browser navigation consistently', () => {
    expect(validatePublicUrl('example.com/path')).toEqual({ allowed: true, url: 'https://example.com/path' });
    expect(validatePublicUrl('http://example.com/a')).toEqual({ allowed: true, url: 'https://example.com/a' });
    expect(validatePublicUrl('//example.com/a')).toEqual({ allowed: true, url: 'https://example.com/a' });
    expect(validatePublicUrl('ftp://example.com')).toMatchObject({ allowed: false, code: 'scheme' });
    expect(validatePublicUrl(SCRIPT_URL)).toMatchObject({ allowed: false, code: 'scheme' });
    expect(validatePublicUrl('http://127.0.0.1/')).toMatchObject({ allowed: false, code: 'private' });
    expect(validatePublicUrl('   ')).toMatchObject({ allowed: false, code: 'empty' });

    expect(isAllowedBrowserNavigation('about:blank')).toBe(true);
    expect(isAllowedBrowserNavigation('https://example.com/a')).toBe(true);
    expect(isAllowedBrowserNavigation('http://127.0.0.1/')).toBe(false);
    expect(isAllowedBrowserNavigation('https://user@127.0.0.1/')).toBe(false);
    expect(isAllowedBrowserNavigation('file:///etc/passwd')).toBe(false);
    expect(isAllowedBrowserNavigation(SCRIPT_URL)).toBe(false);
    expect(isAllowedBrowserNavigation('data:text/html,hi')).toBe(false);
    expect(isAllowedBrowserNavigation('intent://scan/#Intent;end')).toBe(false);
  });

  it('compares origins with default ports normalized', () => {
    expect(originOf('https://user:pw@Example.com:443/a?b=1')).toBe('https://example.com');
    expect(originOf('http://example.com:80/a')).toBe('http://example.com');
    expect(originOf('http://example.com:8080/a')).toBe('http://example.com:8080');
    expect(originOf('http://[2606:4700::1111]:8080/a')).toBe('http://[2606:4700::1111]:8080');
    expect(originOf('about:blank')).toBe('');
    expect(isSameOrigin('https://a.example/x', 'https://a.example:443/y')).toBe(true);
    expect(isSameOrigin('https://a.example/x', 'https://b.example/x')).toBe(false);
    expect(isSameOrigin('', 'https://a.example')).toBe(false);
    expect(resolveRedirectUrl('https://a.example/one/two', '/next')).toBe('https://a.example/next');
    expect(resolveRedirectUrl('https://a.example/one/two', 'https://b.example/x')).toBe('https://b.example/x');
    expect(resolveRedirectUrl('https://a.example/', SCRIPT_URL)).toBe(SCRIPT_URL);
  });

  it('checks DNS answers for private addresses and fails open only when DNS cannot answer', async () => {
    const calls: string[] = [];
    const fetchImpl = httpFetch(['evil.example'], {}, calls);
    const privateAnswer = await checkUrlSafety('https://evil.example/', { fetchImpl });
    expect(privateAnswer).toMatchObject({ allowed: false, code: 'dns', dnsChecked: true });
    expect(privateAnswer.reason).toContain('evil.example');
    expect(privateAnswer.reason).toContain('10.0.0.5');

    calls.length = 0;
    const publicAnswer = await checkUrlSafety('https://public.example/', { fetchImpl });
    expect(publicAnswer).toMatchObject({ allowed: true, dnsChecked: true, addresses: ['93.184.216.34'] });
    expect(calls.every((url) => url.startsWith('https://cloudflare-dns.com/dns-query'))).toBe(true);

    calls.length = 0;
    expect(await checkUrlSafety('https://evil.example/', { fetchImpl, resolveDns: false })).toMatchObject({ allowed: true, dnsChecked: false });
    expect(calls).toEqual([]);

    calls.length = 0;
    expect(await checkUrlSafety('https://8.8.8.8/', { fetchImpl })).toMatchObject({ allowed: true, addresses: ['8.8.8.8'], dnsChecked: false });
    expect(calls).toEqual([]);

    const broken = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const offline = await checkUrlSafety('https://public.example/', { fetchImpl: broken });
    expect(offline).toMatchObject({ allowed: true, dnsChecked: false });
  });

  it('checks every redirect hop and refuses private, non-web or looping redirects', async () => {
    const calls: string[] = [];
    const routes: Record<string, Handler> = {
      'https://public.example/start': () => fakeResponse({ status: 302, location: 'http://public.example/next' }),
      'https://public.example/next': () => fakeResponse({ status: 200, url: 'https://public.example/next' }),
    };
    const fetchImpl = httpFetch([], routes, calls);
    const response = await fetchPublicUrl('https://public.example/start', {}, { fetchImpl });
    expect(response.status).toBe(200);
    expect(calls).toContain('https://public.example/next');
    expect(calls).not.toContain('http://public.example/next');
    const manualCall = calls.indexOf('https://public.example/next');
    expect(manualCall).toBeGreaterThan(0);

    const privateCalls: string[] = [];
    const privateRoutes: Record<string, Handler> = {
      'https://public.example/start': () => fakeResponse({ status: 302, location: 'http://127.0.0.1/admin' }),
    };
    const privateFetch = httpFetch([], privateRoutes, privateCalls);
    await expect(fetchPublicUrl('https://public.example/start', {}, { fetchImpl: privateFetch })).rejects.toThrow('redirected to http://127.0.0.1/admin');
    expect(privateCalls.some((url) => url.includes('127.0.0.1') && !url.includes('cloudflare'))).toBe(false);

    const schemeCalls: string[] = [];
    const schemeRoutes: Record<string, Handler> = {
      'https://public.example/go': () => fakeResponse({ status: 302, location: SCRIPT_URL }),
    };
    const schemeFetch = httpFetch([], schemeRoutes, schemeCalls);
    await expect(fetchPublicUrl('https://public.example/go', {}, { fetchImpl: schemeFetch })).rejects.toThrow('Blocked: the page redirected');

    const loopCalls: string[] = [];
    const loopRoutes: Record<string, Handler> = {
      'https://public.example/loop': () => fakeResponse({ status: 302, location: '/loop' }),
    };
    const loopFetch = httpFetch([], loopRoutes, loopCalls);
    await expect(fetchPublicUrl('https://public.example/loop', {}, { fetchImpl: loopFetch, maxHops: 2 })).rejects.toThrow('too many times');

    const dnsCalls: string[] = [];
    const dnsRoutes: Record<string, Handler> = {
      'https://public.example/start': () => fakeResponse({ status: 302, location: 'https://evil.example/admin' }),
    };
    const dnsFetch = httpFetch(['evil.example'], dnsRoutes, dnsCalls);
    await expect(fetchPublicUrl('https://public.example/start', {}, { fetchImpl: dnsFetch })).rejects.toThrow('resolves to a private or local address');
    expect(dnsCalls.some((url) => url.startsWith('https://evil.example'))).toBe(false);
  });

  it('uses a safe fallback when manual redirects hide their location, and checks the final address', async () => {
    const opaqueFetch = (async (input: unknown, init?: RequestInit): Promise<Response> => {
      const url = String(input);
      if (url.startsWith('https://cloudflare-dns.com')) return dohJson([{ type: 1, data: '93.184.216.34' }]);
      if (init?.redirect === 'manual') return fakeResponse({ status: 0, url: '' });
      return fakeResponse({ status: 200, url: 'http://192.168.1.1/secret' });
    }) as unknown as typeof fetch;
    await expect(fetchPublicUrl('https://public.example/start', {}, { fetchImpl: opaqueFetch })).rejects.toThrow('private or local network');

    const finalCalls: string[] = [];
    const sneakyFetch = (async (input: unknown): Promise<Response> => {
      const url = String(input);
      finalCalls.push(url);
      return fakeResponse({ status: 200, url: 'http://10.0.0.2/' });
    }) as unknown as typeof fetch;
    await expect(fetchPublicUrl('https://public.example/start', {}, { fetchImpl: sneakyFetch, resolveDns: false })).rejects.toThrow('private or local network');
    expect(finalCalls).toEqual(['https://public.example/start']);
  });
});

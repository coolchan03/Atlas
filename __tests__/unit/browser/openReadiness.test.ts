import { BrowserService } from '../../../src/services/browser/browserService';

const SNAPSHOT = { url: 'https://example.com/', title: 'Example Domain', text: 'Example', elements: [] };
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

function attachWithReply(svc: BrowserService, loads: string[]) {
  svc.attach({
    load: (url) => loads.push(url),
    run: (script) => {
      const requestId = /var REQ = "([^"]+)"/.exec(script)?.[1];
      const action = /var OP = "([^"]+)"/.exec(script)?.[1];
      const epoch = Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0);
      if (requestId) queueMicrotask(() => svc.receive(JSON.stringify({ atlas: 'browser', requestId, action, epoch, origin: 'https://example.com', ok: true, snapshot: SNAPSHOT })));
    },
  });
}

describe('browser page open on Android and Windows', () => {
  it('waits for the new WebView first page before injecting the address, and ignores a late about:blank', async () => {
    const svc = new BrowserService();
    const loads: string[] = [];
    attachWithReply(svc, loads);
    expect(svc.isReady()).toBe(true);
    expect(svc.isPageReady()).toBe(false);

    const opening = svc.open('https://example.com/', () => undefined);
    await flush();
    expect(loads).toEqual([]);
    svc.pageLoaded('about:blank');
    await flush();
    expect(loads).toEqual(['https://example.com/']);
    // A late blank load does not finish the target page wait.
    svc.pageLoaded('about:blank');
    svc.pageLoaded('https://example.com/');
    await opening;
    expect(svc.isPageReady()).toBe(true);
  });

  it('retries the address once when the first injected load never reports back', async () => {
    jest.useFakeTimers();
    try {
      const svc = new BrowserService();
      const loads: string[] = [];
      attachWithReply(svc, loads);
      const opening = svc.open('https://example.com/', () => undefined);
      svc.pageLoaded('about:blank');
      await jest.advanceTimersByTimeAsync(0);
      expect(loads).toEqual(['https://example.com/']);
      // First load times out; the service injects the address again and the answer comes on the retry.
      await jest.advanceTimersByTimeAsync(30000);
      expect(loads).toEqual(['https://example.com/', 'https://example.com/']);
      svc.pageLoaded('https://example.com/');
      await jest.advanceTimersByTimeAsync(0);
      await opening;
      expect(loads).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

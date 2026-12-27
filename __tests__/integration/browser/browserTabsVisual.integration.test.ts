import { BrowserService, type Confirm } from '../../../src/services/browser/browserService';
import { VISUAL_STALE, VISUAL_UNAVAILABLE } from '../../../src/services/browser/browserVisual';
import type { PageElement } from '../../../src/services/browser/pageSnapshot';

interface Sent { id: string; op: string; epoch: number; script: string }

const originOfUrl = (url: string): string => {
  const m = /^(https?:\/\/[^/]+)/.exec(url);
  return m ? m[1] : '';
};

function scriptMeta(script: string): { id: string; op: string; epoch: number } {
  return {
    id: /var REQ = "([^"]+)"/.exec(script)?.[1] ?? '',
    op: /var OP = "([^"]+)"/.exec(script)?.[1] ?? '',
    epoch: Number(/var EPOCH = (\d+)/.exec(script)?.[1] ?? 0),
  };
}

const waitFor = async (predicate: () => boolean, ms = 3000): Promise<void> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Condition was not met in time');
};

describe('browser tabs (N09)', () => {
  it('opens, switches, lists and closes tabs with per-tab state and cleanup', async () => {
    const svc = new BrowserService();
    const tabUrls = new Map<string, string>();
    let activeUrl = 'about:blank';
    let origin = '';
    let made = 1;
    const bridge = {
      load: (url: string) => { activeUrl = url; origin = originOfUrl(url); setTimeout(() => svc.pageLoaded(url), 0); },
      run: (script: string) => {
        const { id, op, epoch } = scriptMeta(script);
        const base = op === 'snapshot'
          ? { ok: true, snapshot: { url: activeUrl, title: `Title ${activeUrl.split('/').pop() || ''}`, text: 'Page text', elements: [] } }
          : { ok: true };
        setTimeout(() => svc.receive(JSON.stringify({ atlas: 'browser', requestId: id, action: op, epoch, origin, ...base })), 0);
      },
      createTab: jest.fn(async (url: string) => {
        const id = `extra-${made += 1}`;
        tabUrls.set(id, url);
        activeUrl = url;
        origin = originOfUrl(url);
        setTimeout(() => svc.pageLoaded(url), 0);
        return id;
      }),
      switchTab: jest.fn(async (id: string) => {
        const url = tabUrls.get(id) ?? 'https://one.example/a';
        activeUrl = url;
        origin = originOfUrl(url);
        setTimeout(() => svc.pageLoaded(url), 0);
      }),
      closeTab: jest.fn(async () => undefined),
    };
    svc.attach(bridge);
    svc.pageLoaded('about:blank');
    await svc.open('https://one.example/a', () => undefined);
    expect(svc.listTabs()).toEqual([expect.objectContaining({ url: 'https://one.example/a', active: true })]);

    const second = await svc.openTab('https://two.example/b');
    expect(second.title).toBe('Title b');
    expect(svc.listTabs().map((t) => [t.url, t.active])).toEqual([
      ['https://one.example/a', false],
      ['https://two.example/b', true],
    ]);
    await svc.switchTab('tab-1');
    expect(bridge.switchTab).toHaveBeenCalledWith('tab-1');
    expect(svc.listTabs().find((t) => t.id === 'tab-1')?.active).toBe(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect((await svc.read()).title).toBe('Title a');

    await svc.closeTab('extra-2');
    expect(bridge.closeTab).toHaveBeenCalledWith('extra-2');
    expect(svc.listTabs().map((t) => t.id)).toEqual(['tab-1']);
    await svc.closeTab('tab-1');
    expect(svc.listTabs()).toEqual([]);
  });

  it('uses the host active tab id so initial and recreated tabs keep one shared id (F02)', async () => {
    const svc = new BrowserService();
    let current = 'https://one.example/a';
    let origin = originOfUrl(current);
    const shown: string[] = [];
    let hostActive = 'host-tab-7';
    const bridge = {
      load: (url: string) => { current = url; origin = originOfUrl(url); setTimeout(() => svc.pageLoaded(url), 0); },
      run: (script: string) => {
        const { id, op, epoch } = scriptMeta(script);
        const base = op === 'snapshot'
          ? { ok: true, snapshot: { url: current, title: 'Page', text: 'Text', elements: [] } }
          : { ok: true };
        setTimeout(() => svc.receive(JSON.stringify({ atlas: 'browser', requestId: id, action: op, epoch, origin, ...base })), 0);
      },
      activeTabId: () => hostActive,
      createTab: async (url: string) => { shown.push(url); hostActive = 'host-tab-8'; current = url; origin = originOfUrl(url); setTimeout(() => svc.pageLoaded(url), 0); return 'host-tab-8'; },
      switchTab: async () => undefined,
      closeTab: async () => undefined,
    };
    svc.attach(bridge);
    svc.pageLoaded('about:blank');
    await svc.open('https://one.example/a', () => undefined);
    expect(svc.listTabs()).toEqual([expect.objectContaining({ id: 'host-tab-7', active: true })]);
    await svc.openTab('https://two.example/b');
    expect(svc.listTabs().map((t) => t.id)).toEqual(['host-tab-7', 'host-tab-8']);
    expect(shown).toEqual(['https://two.example/b']);
  });

  it('reports a clear limitation when the bridge cannot make or switch tabs', async () => {
    const svc = new BrowserService();
    svc.attach({ load: () => undefined, run: () => undefined });
    svc.pageLoaded('https://one.example/a');
    expect(svc.listTabs()).toHaveLength(1);
    await expect(svc.openTab('https://two.example/b')).rejects.toThrow(/cannot keep more than one tab/);
    await expect(svc.switchTab('missing')).rejects.toThrow(/no tab/);
    await expect(svc.closeTab('tab-1')).rejects.toThrow(/cannot close tabs/);
  });

  it('fails closed with a clear message when screenshots are not available', async () => {
    const svc = new BrowserService();
    svc.attach({ load: () => undefined, run: () => undefined });
    svc.pageLoaded('https://one.example/a');
    await expect(svc.captureScreenshot()).rejects.toThrow(VISUAL_UNAVAILABLE);
    expect(await svc.visualLocate('Save')).toBeNull();
  });

  it('rejects a delayed reply from a background tab and cancels pending requests on a tab switch (L06)', async () => {
    const svc = new BrowserService();
    const sent: Sent[] = [];
    let activeTab = 'host-tab-7';
    svc.attach({
      load: () => undefined,
      run: (script: string) => { sent.push({ ...scriptMeta(script), script }); },
      activeTabId: () => activeTab,
    });
    svc.pageLoaded('https://one.example/a');
    const reading = svc.read();
    await waitFor(() => sent.length === 1);
    const first = sent[0];
    const reply = (origin: string) => JSON.stringify({
      atlas: 'browser', requestId: first.id, action: 'snapshot', epoch: first.epoch, origin, ok: true,
      snapshot: { url: `${origin}/a`, title: 'A', text: 'A', elements: [] },
    });
    expect(svc.receive(reply('https://two.example'), { tabId: 'host-tab-8', url: 'https://two.example/b' })).toBe(false);
    expect(svc.receive(reply('https://one.example'), { tabId: 'host-tab-8', url: 'https://one.example/a' })).toBe(false);

    activeTab = 'host-tab-8';
    svc.tabChanged('https://two.example/b');
    expect(svc.receive(reply('https://one.example'), { tabId: 'host-tab-7', url: 'https://one.example/a' })).toBe(false);
    await expect(reading).rejects.toThrow(/page changed|did not answer/);

    const next = svc.read();
    await waitFor(() => sent.length === 2);
    const second = sent[1];
    const oldTabReply = JSON.stringify({
      atlas: 'browser', requestId: second.id, action: 'snapshot', epoch: second.epoch, origin: 'https://one.example', ok: true,
      snapshot: { url: 'https://one.example/a', title: 'Wrong tab', text: 'Wrong tab', elements: [] },
    });
    expect(svc.receive(oldTabReply, { tabId: 'host-tab-7', url: 'https://one.example/a' })).toBe(false);
    const rightTabReply = JSON.stringify({
      atlas: 'browser', requestId: second.id, action: 'snapshot', epoch: second.epoch, origin: 'https://two.example', ok: true,
      snapshot: { url: 'https://two.example/b', title: 'Right tab', text: 'Right tab', elements: [] },
    });
    expect(svc.receive(rightTabReply, { tabId: 'host-tab-8', url: 'https://two.example/b' })).toBe(true);
    expect((await next).title).toBe('Right tab');
  });
});

describe('screenshot-backed visual fallback (N09)', () => {
  function makeVisualHarness() {
    const svc = new BrowserService();
    let origin = 'https://shop.example';
    const sent: Sent[] = [];
    const bridge = {
      load: (url: string) => { origin = originOfUrl(url); setTimeout(() => svc.pageLoaded(url), 0); },
      run: (script: string) => {
        const meta = scriptMeta(script);
        sent.push({ ...meta, script });
        const base = meta.op === 'snapshot'
          ? { ok: true, snapshot: { url: `${origin}/cart`, title: 'Cart', text: 'Cart', elements: [] } }
          : { ok: true };
        setTimeout(() => svc.receive(JSON.stringify({ atlas: 'browser', requestId: meta.id, action: meta.op, epoch: meta.epoch, origin, ...base })), 0);
      },
      captureScreenshot: jest.fn(async (): Promise<{ data: string; width: number; height: number; capturedAt?: number }> => ({ data: 'AAAA', width: 400, height: 800 })),
      locateVisual: jest.fn(async (query: string) => (query === 'Save changes' ? { x: 120, y: 300 } : null)),
      tapAt: jest.fn(async () => undefined),
    };
    svc.attach(bridge);
    svc.pageLoaded('about:blank');
    return { svc, bridge, sent };
  }

  it('finds a control the DOM pass missed in a screenshot and taps it only after a yes', async () => {
    const h = makeVisualHarness();
    await h.svc.open('https://shop.example/cart', () => undefined);
    const page = await h.svc.read({ find: 'Save changes' });
    const visual = page.elements.find((el) => el.label === 'Save changes');
    expect(visual?.visualTarget).toEqual({ x: 120, y: 300 });
    expect(h.bridge.captureScreenshot).toHaveBeenCalled();
    expect(h.bridge.locateVisual).toHaveBeenCalledWith('Save changes', expect.objectContaining({ width: 400, height: 800 }));

    const deny: Confirm = async () => 'deny';
    expect(await h.svc.click(visual!.id, deny)).toContain('did not allow');
    expect(h.bridge.tapAt).not.toHaveBeenCalled();
    const allow: Confirm = async () => 'once';
    const result = await h.svc.click(visual!.id, allow);
    expect(result).toContain('screenshot fallback');
    expect(result).toContain('not proof');
    expect(h.bridge.tapAt).toHaveBeenCalledWith(120, 300);
    expect(h.bridge.tapAt).toHaveBeenCalledTimes(1);

    // A retry of the same visual target in the same page must not tap or submit a second time (L01).
    const again = await h.svc.click(visual!.id, allow);
    expect(again).toContain('already tapped once');
    expect(h.bridge.tapAt).toHaveBeenCalledTimes(1);
  });

  it('rejects a stale screenshot before finding or tapping a control (L02)', async () => {
    const h = makeVisualHarness();
    h.bridge.captureScreenshot.mockResolvedValue({ data: 'AAAA', width: 400, height: 800, capturedAt: Date.now() - 60_000 });
    await h.svc.open('https://shop.example/cart', () => undefined);
    await expect(h.svc.read({ find: 'Save changes' })).rejects.toThrow(VISUAL_STALE);
    expect(h.bridge.tapAt).not.toHaveBeenCalled();
  });

  it('stops a visual tap with a clear message when the bridge has no tap primitive', async () => {
    const h = makeVisualHarness();
    const bridgeNoTap = { ...h.bridge, tapAt: undefined };
    h.svc.reset();
    h.svc.attach(bridgeNoTap);
    h.svc.pageLoaded('about:blank');
    await h.svc.open('https://shop.example/cart', () => undefined);
    const page = await h.svc.read({ find: 'Save changes' });
    const visual = page.elements.find((el) => el.label === 'Save changes') as PageElement;
    await expect(h.svc.click(visual.id, async () => 'once')).rejects.toThrow(VISUAL_UNAVAILABLE);
  });
});

describe('strict sender metadata on the browser bridge (N14)', () => {
  it('requires the native sender URL when strict mode is on', async () => {
    const svc = new BrowserService({ requireSender: true });
    const sent: Sent[] = [];
    svc.attach({
      load: () => undefined,
      run: (script: string) => {
        const meta = scriptMeta(script);
        sent.push({ ...meta, script });
      },
    });
    svc.pageLoaded('https://example.com/');
    const reading = svc.read();
    await waitFor(() => sent.length === 1);
    const { id, epoch } = sent[0];
    const good = {
      atlas: 'browser', requestId: id, action: 'snapshot', epoch, origin: 'https://example.com', ok: true,
      snapshot: { url: 'https://example.com/', title: 'Strict', text: 'ok', elements: [] },
    };
    expect(svc.receive(JSON.stringify(good))).toBe(false);
    expect(svc.receive(JSON.stringify(good), { url: 'https://evil.example/page' })).toBe(false);
    expect(svc.receive(JSON.stringify({ ...good, origin: undefined }))).toBe(false);
    expect(svc.receive(JSON.stringify(good), { url: 'https://example.com/page' })).toBe(true);
    expect((await reading).title).toBe('Strict');
  });
});

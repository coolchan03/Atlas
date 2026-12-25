/**
 * On the desktop, pages the app builds from html (code playground, Python, TypeScript, previews) must not be srcdoc frames:
 * a srcdoc frame inherits the app window's policy, which allows no inline scripts, eval or CDN. The shim registers the page
 * with the desktop shell and loads it from its own address. In a plain browser (no shell) srcdoc stays.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import WebView, { sandboxPageHost } from '../../../web/src/shims/webview';

type Host = { register: jest.Mock; release: jest.Mock };

function installHost(register?: jest.Mock): Host {
  let n = 0;
  const host: Host = {
    register: register ?? jest.fn(async () => { n += 1; return { id: `id${n}`, url: `atlas-sandbox://page/${String(n).padStart(32, '0')}` }; }),
    release: jest.fn(async () => true),
  };
  (globalThis as any).atlasHost = { sandboxPages: host };
  return host;
}

const frames = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.type === 'iframe');

async function render(element: React.ReactElement) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => { renderer = TestRenderer.create(element); });
  return renderer;
}

afterEach(() => { delete (globalThis as any).atlasHost; });

describe('web WebView shim on the desktop', () => {
  it('uses srcdoc when no desktop shell is present', async () => {
    expect(sandboxPageHost()).toBeUndefined();
    const r = await render(<WebView source={{ html: '<p>x</p>' }} />);
    const [frame] = frames(r);
    expect(frame.props.srcDoc).toContain('<p>x</p>');
    expect(frame.props.src).toBeUndefined();
  });

  it('loads a code page from its own desktop address, with the bridge inside it', async () => {
    const host = installHost();
    const onLoadEnd = jest.fn();
    const r = await render(<WebView source={{ html: '<html><head></head><body>run</body></html>' }} onLoadEnd={onLoadEnd} />);
    expect(host.register).toHaveBeenCalledTimes(1);
    const registered = host.register.mock.calls[0][0] as string;
    expect(registered).toContain('ReactNativeWebView');
    expect(registered).toContain('run');
    const [frame] = frames(r);
    expect(frame.props.src).toBe(`atlas-sandbox://page/${'1'.padStart(32, '0')}`);
    expect(frame.props.srcDoc).toBeUndefined();
    expect(frame.props.sandbox).toBe('allow-scripts');
  });

  it('shows no frame until the address is ready, so the app never talks to an empty page', async () => {
    let resolve!: (v: { id: string; url: string }) => void;
    installHost(jest.fn(() => new Promise((r) => { resolve = r; })));
    const onLoadEnd = jest.fn();
    const r = await render(<WebView source={{ html: '<p>x</p>' }} onLoadEnd={onLoadEnd} />);
    expect(frames(r)).toHaveLength(0);
    await act(async () => { resolve({ id: 'a', url: 'atlas-sandbox://page/aaaa' }); });
    expect(frames(r)[0].props.src).toBe('atlas-sandbox://page/aaaa');
  });

  it('releases the page when the program changes and when the frame goes away', async () => {
    const host = installHost();
    const r = await render(<WebView source={{ html: '<p>one</p>' }} />);
    await act(async () => { r.update(<WebView source={{ html: '<p>two</p>' }} />); });
    expect(host.release).toHaveBeenCalledWith('id1');
    expect(frames(r)[0].props.src).toBe(`atlas-sandbox://page/${'2'.padStart(32, '0')}`);
    await act(async () => { r.unmount(); });
    expect(host.release).toHaveBeenCalledWith('id2');
  });

  it('falls back to srcdoc if the shell refuses the page', async () => {
    installHost(jest.fn(async () => { throw new Error('This page is too large to show.'); }));
    const r = await render(<WebView source={{ html: '<p>big</p>' }} />);
    expect(frames(r)[0].props.srcDoc).toContain('<p>big</p>');
  });

  it('opens a real website in the desktop guest webview, not an iframe, so page scripts can run', async () => {
    const host = installHost();
    const r = await render(<WebView source={{ uri: 'https://example.com' }} />);
    expect(host.register).not.toHaveBeenCalled();
    expect(frames(r)).toHaveLength(0);
    const [guest] = r.root.findAll((n) => n.type === 'webview');
    expect(guest.props.src).toBe('https://example.com');
    expect(guest.props.partition).toBe('persist:atlas-browser');
  });
});

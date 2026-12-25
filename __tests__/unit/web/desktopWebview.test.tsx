/**
 * The Windows browser uses Electron's guest <webview>: page scripts wait for dom-ready, run through executeJavaScript,
 * and their reply comes back to onMessage; load and navigation events reach the Browser screen.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import WebView, { type WebViewHandle } from '../../../web/src/shims/webview';

it('queues browser page scripts until dom-ready, returns their reply, and reports the loaded address', async () => {
  (globalThis as any).atlasHost = { platform: 'win32' };
  const listeners: Record<string, Array<() => void>> = {};
  const scripts: string[] = [];
  const guest = {
    addEventListener: (name: string, fn: () => void) => { (listeners[name] ||= []).push(fn); },
    removeEventListener: (name: string, fn: () => void) => { listeners[name] = (listeners[name] || []).filter((f) => f !== fn); },
    executeJavaScript: jest.fn(async (script: string) => { scripts.push(script); return JSON.stringify({ atlas: 'browser', ok: true }); }),
    getURL: () => 'https://example.com/checkout',
    capturePage: jest.fn(async () => ({
      getSize: () => ({ width: 800, height: 600 }),
      toDataURL: () => 'data:image/png;base64,AAAA',
    })),
  };
  const onMessage = jest.fn();
  const onLoadEnd = jest.fn();
  const onNavigationStateChange = jest.fn();
  const ref = React.createRef<WebViewHandle>();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <WebView ref={ref} source={{ uri: 'about:blank' }} onMessage={onMessage} onLoadEnd={onLoadEnd} onNavigationStateChange={onNavigationStateChange} />,
      { createNodeMock: () => guest },
    );
  });
  expect(renderer.root.findAll((n) => n.type === 'webview')[0].props.src).toBe('about:blank');
  expect(renderer.root.findAll((n) => n.type === 'webview')[0].props.partition).toBe('persist:atlas-browser');

  await act(async () => { ref.current?.injectJavaScript('window.ReactNativeWebView.postMessage(JSON.stringify({ ok: true }));'); });
  expect(guest.executeJavaScript).not.toHaveBeenCalled();
  await act(async () => { listeners['dom-ready']?.forEach((fn) => fn()); await Promise.resolve(); });
  expect(guest.executeJavaScript).toHaveBeenCalledTimes(1);
  expect(scripts[0]).toContain('window.ReactNativeWebView');
  expect(onMessage).toHaveBeenCalledWith({ nativeEvent: { data: JSON.stringify({ atlas: 'browser', ok: true }) } });

  await act(async () => { listeners['did-finish-load']?.forEach((fn) => fn()); });
  expect(onLoadEnd).toHaveBeenCalledWith({ nativeEvent: { url: 'https://example.com/checkout' } });
  expect(onNavigationStateChange).toHaveBeenCalledWith({ url: 'https://example.com/checkout' });

  await act(async () => { ref.current?.injectJavaScript('1 + 1;'); });
  expect(guest.executeJavaScript).toHaveBeenCalledTimes(2);

  const readDataUrl = jest.fn(async () => ({
    width: 800, height: 600,
    lines: [{ text: 'Save changes', left: 0.25, top: 0.5, width: 0.25, height: 0.1 }],
  }));
  (globalThis as any).atlasHost = { platform: 'win32', ocr: { readDataUrl } };
  const shot = await ref.current?.captureScreenshot?.();
  expect(shot).toMatchObject({ dataUrl: 'data:image/png;base64,AAAA', width: 800, height: 600 });
  expect(typeof shot?.capturedAt).toBe('number');
  expect(await ref.current?.locateVisual?.('Save changes', shot!)).toEqual({ x: 300, y: 330 });
  expect(readDataUrl).toHaveBeenCalledWith('data:image/png;base64,AAAA');
  readDataUrl.mockResolvedValueOnce({ __err: { message: 'Windows OCR is not ready.' } } as never);
  await expect(ref.current?.locateVisual?.('Save changes', shot!)).rejects.toThrow('Windows OCR is not ready.');

  renderer.unmount();
  delete (globalThis as any).atlasHost;
});

it('fails closed with no screenshot or locator methods on a plain web iframe', async () => {
  delete (globalThis as any).atlasHost;
  const ref = React.createRef<WebViewHandle>();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<WebView ref={ref} source={{ uri: 'about:blank' }} />);
  });
  expect(ref.current?.captureScreenshot).toBeUndefined();
  expect(ref.current?.locateVisual).toBeUndefined();
  renderer.unmount();
});

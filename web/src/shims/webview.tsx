/// <reference lib="dom" />
/**
 * react-native-webview on the web: an iframe with the same props the app uses (source html or uri, onMessage,
 * onLoadEnd, injectJavaScript through a ref). The page talks to the app through window.ReactNativeWebView.postMessage,
 * as it does in the phone's WebView, so the sandbox pages work unchanged. The iframe has scripts only (no same-origin
 * access), so the app reaches into it by message, not by reference.
 *
 * On the desktop, a page built from html is not a srcdoc frame: a srcdoc frame inherits the app window's
 * Content-Security-Policy, which allows no inline scripts, eval or CDN, so the code playground, Python and TypeScript could
 * never run there. The desktop shell serves each such page from its own address instead (desktop/lib/sandboxPages.cjs).
 *
 * A real website in the Windows app is different: an iframe on another origin cannot be scripted and many sites refuse to
 * load in a frame at all. Those pages use Electron's guest <webview>, whose executeJavaScript runs in the page itself, so
 * browse_open, browse_read, browse_click and browse_type work on Windows as they do in the Android WebView.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { VISUAL_UNAVAILABLE, type BrowserScreenshot, type VisualPoint } from '../../../src/services/browser/browserVisual';
import { matchVisualPoint } from '../../../src/services/browser/visualLocator';

const TAG = 'atlas-webview';
const BROWSER_PARTITION = 'persist:atlas-browser';
const FRAME_STYLE = { border: 0, width: '100%', height: '100%' };

/** Installed at the top of every page: postMessage goes to the parent, and injected scripts run inside the page. */
export const bootstrapScript = (): string =>
  `<script>(function(){window.ReactNativeWebView={postMessage:function(s){parent.postMessage({"${TAG}":true,data:String(s)},'*');}};` +
  `window.addEventListener('message',function(e){if(e.data&&e.data["${TAG}"]==='inject'){try{(0,eval)(e.data.script);}catch(err){}}});})();</script>`;

/** Puts the bootstrap first in the page's head, so it runs before the page's own scripts. */
export function wrapHtml(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + bootstrapScript() + html.slice(head.index + head[0].length);
  // Keep a doctype first, or the page falls into quirks mode.
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) return html.slice(0, doctype[0].length) + bootstrapScript() + html.slice(doctype[0].length);
  return bootstrapScript() + html;
}

/** True only for messages from this iframe's own page that carry the bridge tag. */
export function isFromPage(event: { source?: unknown; data?: unknown }, page: unknown): boolean {
  return !!page && event.source === page && !!event.data && typeof event.data === 'object' && (event.data as Record<string, unknown>)[TAG] === true;
}

export interface WebViewProps {
  source?: { html?: string; uri?: string };
  originWhitelist?: string[];
  javaScriptEnabled?: boolean;
  setSupportMultipleWindows?: boolean;
  onShouldStartLoadWithRequest?: (request: { url: string }) => boolean;
  onMessage?: (e: { nativeEvent: { data: string } }) => void;
  onLoadStart?: () => void;
  onLoadEnd?: (e?: { nativeEvent: { url: string } }) => void;
  onNavigationStateChange?: (nav: { url: string }) => void;
  style?: object;
  testID?: string;
}

/**
 * The iframe's sandbox flags. A page with scripts off gets none, so it cannot run code. A page built from html the app
 * holds (code playground, previews, engines) gets scripts only: no forms or new windows, which could carry its data to
 * another site. Only a page loaded from an address (the browser) keeps forms and new windows.
 */
export function iframeSandbox(props: Pick<WebViewProps, 'javaScriptEnabled' | 'source' | 'setSupportMultipleWindows'>): string {
  if (props.javaScriptEnabled === false) return '';
  if (typeof props.source?.html === 'string' || props.setSupportMultipleWindows === false) return 'allow-scripts';
  return 'allow-scripts allow-forms allow-popups';
}

export interface WebViewHandle {
  injectJavaScript: (script: string) => void;
  /** Windows guest webview only: captures the page for the visual fallback. Plain web iframes do not have it. */
  captureScreenshot?: () => Promise<BrowserScreenshot>;
  /** Windows guest webview only: reads the screenshot with Windows OCR and finds a control's words. */
  locateVisual?: (query: string, screenshot: BrowserScreenshot) => Promise<VisualPoint | null>;
}

/** Wraps a page script for Electron's executeJavaScript: defines the bridge, runs the script, and returns the page reply. */
export function desktopBridgeScript(script: string): string {
  return `(function(){var __out=null;try{window.ReactNativeWebView={postMessage:function(s){__out=String(s);}};}catch(e){}try{${script}}catch(e){}return __out;})();`;
}

/** The desktop shell's store for code pages; absent in a plain browser, where srcdoc frames work. */
export interface SandboxPageHost {
  register(html: string): Promise<{ id: string; url: string }>;
  release(id: string): Promise<unknown>;
}

export function sandboxPageHost(): SandboxPageHost | undefined {
  const host = (globalThis as { atlasHost?: { sandboxPages?: SandboxPageHost } }).atlasHost?.sandboxPages;
  return host && typeof host.register === 'function' ? host : undefined;
}

/** Where a page built from html loads: its desktop address once registered, or srcdoc when no desktop host exists. */
export type HostedPage = { kind: 'srcdoc' } | { kind: 'pending' } | { kind: 'hosted'; url: string };

/** Registers [html] with the desktop host (when there is one) and releases it when the page changes or goes away. */
export function useHostedPage(html: string | undefined): HostedPage {
  const host = html === undefined ? undefined : sandboxPageHost();
  const [page, setPage] = useState<{ html: string; url: string } | { html: string; failed: true } | null>(null);
  useEffect(() => {
    if (!host || html === undefined) return undefined;
    let live = true;
    let id: string | undefined;
    host.register(html).then(
      (r) => { id = r.id; if (live) setPage({ html, url: r.url }); else void host.release(r.id).catch(() => undefined); },
      () => { if (live) setPage({ html, failed: true }); },
    );
    return () => { live = false; if (id) void host.release(id).catch(() => undefined); };
  }, [host, html]);
  if (!host || html === undefined) return { kind: 'srcdoc' };
  if (!page || page.html !== html) return { kind: 'pending' };
  return 'url' in page ? { kind: 'hosted', url: page.url } : { kind: 'srcdoc' };
}

function hasDesktopHost(): boolean {
  return !!(globalThis as { atlasHost?: unknown }).atlasHost;
}

/** A website in the Windows app: Electron's guest webview, which can run page scripts and reply with the result. */
const DesktopWebView = forwardRef<WebViewHandle, WebViewProps>(function DesktopWebView(props, ref) {
  const guest = useRef<any>(null);
  const queued = useRef<string[]>([]);
  const ready = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const frameStyle = { ...FRAME_STYLE, ...(props.style as object) };

  const run = (script: string) => {
    const el = guest.current;
    // A guest page cannot run scripts until its dom-ready event, so early calls wait in line.
    if (!el || !ready.current || typeof el.executeJavaScript !== 'function') { queued.current.push(script); return; }
    el.executeJavaScript(desktopBridgeScript(script), true)
      .then((out: unknown) => { if (out) propsRef.current.onMessage?.({ nativeEvent: { data: String(out) } }); })
      .catch(() => undefined);
  };
  const url = () => {
    try { return String(guest.current?.getURL?.() || propsRef.current.source?.uri || 'about:blank'); } catch { return String(propsRef.current.source?.uri || 'about:blank'); }
  };
  const captureScreenshot = async (): Promise<BrowserScreenshot> => {
    const el = guest.current;
    if (!el || !ready.current || typeof el.capturePage !== 'function') throw new Error(VISUAL_UNAVAILABLE);
    let image: any;
    try { image = await el.capturePage(); } catch { throw new Error(VISUAL_UNAVAILABLE); }
    const size = image && typeof image.getSize === 'function' ? image.getSize() : null;
    const dataUrl = image && typeof image.toDataURL === 'function' ? image.toDataURL() : '';
    const width = Number(size?.width);
    const height = Number(size?.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || typeof dataUrl !== 'string' || dataUrl.length === 0) {
      throw new Error(VISUAL_UNAVAILABLE);
    }
    return { dataUrl, width, height, capturedAt: Date.now() };
  };
  const locateVisual = async (query: string, screenshot: BrowserScreenshot): Promise<VisualPoint | null> => {
    type OcrHost = { ocr?: { readDataUrl?: (dataUrl: string) => Promise<unknown> } };
    const host = (globalThis as { atlasHost?: OcrHost }).atlasHost?.ocr;
    if (!host || typeof host.readDataUrl !== 'function') return null;
    const dataUrl = screenshot.dataUrl ?? (screenshot.data ? `data:image/png;base64,${screenshot.data}` : '');
    if (!dataUrl) return null;
    const page = await host.readDataUrl(dataUrl) as { lines?: unknown; __err?: { message?: string } } | null;
    if (page && page.__err) throw new Error(page.__err.message || 'The screenshot text could not be read.');
    return matchVisualPoint(query, page?.lines, { width: screenshot.width, height: screenshot.height });
  };
  useImperativeHandle(ref, () => ({ injectJavaScript: run, captureScreenshot, locateVisual }), []);
  useEffect(() => {
    const el = guest.current;
    if (!el) return undefined;
    const flush = () => { const list = queued.current; queued.current = []; list.forEach((s) => run(s)); };
    const onReady = () => { ready.current = true; flush(); };
    const onStart = () => { ready.current = false; propsRef.current.onLoadStart?.(); };
    const onFinish = () => {
      ready.current = true;
      if (queued.current.length) flush();
      propsRef.current.onNavigationStateChange?.({ url: url() });
      propsRef.current.onLoadEnd?.({ nativeEvent: { url: url() } });
    };
    const onNavigate = () => propsRef.current.onNavigationStateChange?.({ url: url() });
    el.addEventListener('dom-ready', onReady);
    el.addEventListener('did-start-loading', onStart);
    el.addEventListener('did-finish-load', onFinish);
    el.addEventListener('did-navigate', onNavigate);
    el.addEventListener('did-navigate-in-page', onNavigate);
    return () => {
      el.removeEventListener('dom-ready', onReady);
      el.removeEventListener('did-start-loading', onStart);
      el.removeEventListener('did-finish-load', onFinish);
      el.removeEventListener('did-navigate', onNavigate);
      el.removeEventListener('did-navigate-in-page', onNavigate);
    };
  }, []);
  return React.createElement('webview', {
    ref: guest,
    src: props.source?.uri ?? 'about:blank',
    partition: BROWSER_PARTITION,
    allowpopups: 'true',
    style: frameStyle,
    'data-testid': props.testID,
  });
});

/** An iframe for inline pages (and browser pages outside the Windows app). */
const FrameWebView = forwardRef<WebViewHandle, WebViewProps>(function FrameWebView(props, ref) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const { source, onMessage, onLoadEnd, style } = props;
  const uri = source?.uri;
  React.useEffect(() => {
    if (!onMessage) return undefined;
    const listener = (event: MessageEvent) => {
      if (isFromPage(event, frame.current?.contentWindow)) onMessage({ nativeEvent: { data: (event.data as { data: string }).data } });
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [onMessage]);
  useImperativeHandle(ref, () => ({
    injectJavaScript: (script: string) => frame.current?.contentWindow?.postMessage({ [TAG]: 'inject', script }, '*'),
  }), []);
  const html = typeof source?.html === 'string' ? wrapHtml(source.html) : undefined;
  const hosted = useHostedPage(html);
  const frameStyle = { ...FRAME_STYLE, ...(style as object) };
  // No frame until the desktop address is ready, so onLoadEnd never fires for an empty page the app would then talk to.
  if (hosted.kind === 'pending') return <div style={frameStyle} />;
  let target: { srcDoc: string } | { src: string };
  if (hosted.kind === 'hosted') target = { src: hosted.url };
  else target = html !== undefined ? { srcDoc: html } : { src: uri ?? 'about:blank' };
  return (
    <iframe
      ref={frame}
      title="Atlantis page"
      sandbox={iframeSandbox(props)}
      {...target}
      onLoad={() => onLoadEnd?.({ nativeEvent: { url: hosted.kind === 'hosted' ? hosted.url : uri ?? 'about:blank' } })}
      style={frameStyle}
    />
  );
});

const WebView = forwardRef<WebViewHandle, WebViewProps>(function WebView(props, ref) {
  if (hasDesktopHost() && typeof props.source?.html !== 'string') return <DesktopWebView {...props} ref={ref} />;
  return <FrameWebView {...props} ref={ref} />;
});

export default WebView;
export { WebView };

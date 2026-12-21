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
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

const TAG = 'atlas-webview';

/** Installed at the top of every page: postMessage goes to the parent, and injected scripts run inside the page. */
export const bootstrapScript = (): string =>
  `<script>(function(){window.ReactNativeWebView={postMessage:function(s){parent.postMessage({"${TAG}":true,data:String(s)},'*');}};` +
  `window.addEventListener('message',function(e){if(e.data&&e.data["${TAG}"]==='inject'){try{(0,eval)(e.data.script);}catch(err){}}});})();</script>`;

/** Puts the bootstrap first in the page's head, so it runs before the page's own scripts. */
export function wrapHtml(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + bootstrapScript() + html.slice(head.index + head[0].length);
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
  onLoadEnd?: () => void;
  style?: object;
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

export interface WebViewHandle { injectJavaScript: (script: string) => void }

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

const WebView = forwardRef<WebViewHandle, WebViewProps>(function WebView(props, ref) {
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
  const frameStyle = { border: 0, width: '100%', height: '100%', ...(style as object) };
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
      onLoad={() => onLoadEnd?.()}
      style={frameStyle}
    />
  );
});

export default WebView;
export { WebView };

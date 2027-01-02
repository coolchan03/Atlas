/**
 * Keeps the hidden code pages (JavaScript playground, Python, TypeScript compiler) from opening other pages or new windows.
 * The pages may use the network for the person's code (fetch, WebSocket, images), while the engine code itself still loads
 * only from ENGINE_CDN.
 */

/** The only server the Python engine and the TypeScript compiler are downloaded from. */
export const ENGINE_CDN = 'https://cdn.jsdelivr.net';

/**
 * Content-Security-Policy for a page that loads its engine from ENGINE_CDN. 'unsafe-eval' and
 * 'wasm-unsafe-eval' let the engine run; connect-src is open so Python and JavaScript code can call APIs.
 */
export const ENGINE_PAGE_POLICY = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' ${ENGINE_CDN}`,
  'connect-src * http: https: ws: wss:',
  'worker-src blob:',
  'img-src * data: blob:',
  "style-src * 'unsafe-inline'",
  'font-src * data:',
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

export const ENGINE_PAGE_POLICY_TAG = `<meta http-equiv="Content-Security-Policy" content="${ENGINE_PAGE_POLICY}">`;

/**
 * For onShouldStartLoadWithRequest: the hidden page may stay on its own document (about:blank, about:srcdoc, data:) and
 * nothing else, so code cannot move the page to another top-level address. Network calls (fetch, WebSocket) still work.
 */
export function stayOnPage(request: { url?: string }): boolean {
  const url = (request?.url ?? '').trim().toLowerCase();
  return url === '' || url.startsWith('about:') || url.startsWith('data:');
}

/** WebView props every hidden code page uses: no top-level navigation away and no new windows. */
export const ISOLATED_PAGE_PROPS = {
  onShouldStartLoadWithRequest: stayOnPage,
  setSupportMultipleWindows: false,
} as const;

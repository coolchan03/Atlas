/**
 * Keeps the hidden code pages (JavaScript playground, Python, TypeScript compiler) from reaching the internet or opening
 * other pages. The model writes the code those pages run, so they must not be able to send anything out of the device.
 * The JavaScript playground loads nothing; Python and TypeScript load only their engine from the one CDN they use.
 */

/** The only server the Python engine and the TypeScript compiler are downloaded from. */
export const ENGINE_CDN = 'https://cdn.jsdelivr.net';

/**
 * Content-Security-Policy for a page that loads its engine from ENGINE_CDN and nothing else. 'unsafe-eval' and
 * 'wasm-unsafe-eval' let the engine run; connect-src lets it fetch its own files (WebAssembly, libraries) from the CDN only.
 */
export const ENGINE_PAGE_POLICY = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' ${ENGINE_CDN}`,
  `connect-src ${ENGINE_CDN}`,
  'worker-src blob:',
  'img-src data: blob:',
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

export const ENGINE_PAGE_POLICY_TAG = `<meta http-equiv="Content-Security-Policy" content="${ENGINE_PAGE_POLICY}">`;

/**
 * For onShouldStartLoadWithRequest: the page may load its own inline document (about:blank, about:srcdoc, data:) and
 * nothing else, so code cannot send data out by moving the page to another address.
 */
export function stayOnPage(request: { url?: string }): boolean {
  const url = (request?.url ?? '').trim().toLowerCase();
  return url === '' || url.startsWith('about:') || url.startsWith('data:');
}

/** WebView props every hidden code page uses: no navigation away and no new windows. */
export const ISOLATED_PAGE_PROPS = {
  onShouldStartLoadWithRequest: stayOnPage,
  setSupportMultipleWindows: false,
} as const;

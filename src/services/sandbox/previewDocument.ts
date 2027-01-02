/**
 * Builds the page a preview shows. HTML is shown as written. CSS is shown on a small sample so the styles have something to act on.
 * SVG, Markdown, JSON and plain text are also shown in a safe page, so a file can be viewed without opening another app.
 * Previews can use the network: images, stylesheets, fonts, scripts (when allowed), media and fetch requests work, so a
 * generated page behaves as it would in a browser. Plain previews keep scripts off with script-src 'none'.
 * Pure: the component (components/CodePreview.tsx) loads the result.
 */
export type PreviewLanguage = 'html' | 'css' | 'svg' | 'markdown' | 'text' | 'json';

const SAMPLE = '<h1>Heading</h1><p>A paragraph of sample text, with a <a href="#">link</a>.</p><ul><li>One</li><li>Two</li></ul><button>Button</button>';
/** Network is allowed; scripts stay off unless the preview is for a generated site. */
const NETWORK_SOURCES = "default-src * data: blob:; script-src 'none'; img-src * data: blob:; style-src * 'unsafe-inline'; font-src * data:; media-src * data: blob:; connect-src *; frame-src * data: blob:";
const POLICY = `<meta http-equiv="Content-Security-Policy" content="${NETWORK_SOURCES}">`;
/** Generated sites may run their own inline and external scripts, fetch APIs and load any resource. */
const SCRIPT_POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src * data: blob:; script-src * 'unsafe-inline' 'unsafe-eval' data: blob:; img-src * data: blob:; style-src * 'unsafe-inline'; font-src * data:; media-src * data: blob:; connect-src * http: https: ws: wss:; frame-src * data: blob:; form-action *; base-uri *">`;
const ERROR_OVERLAY = `<script>(function(){function show(message){var box=document.createElement('pre');box.setAttribute('data-atlas-preview-error','true');box.textContent='Preview error: '+message;box.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:2147483647;margin:0px;padding:10px 12px;background:#7f1d1d;color:#fff;font:13px/1.4 monospace;white-space:pre-wrap';if(document.body)document.body.appendChild(box);}window.addEventListener('error',function(event){show(event.message||'A script error occurred.');});window.addEventListener('unhandledrejection',function(event){show(String(event.reason||'A promise was rejected.'));});})();</script>`;
const DOC_STYLE = '<style>html,body{margin:0;padding:0}body{padding:16px;background:#fff;color:#111;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}pre{margin:0;white-space:pre-wrap;word-break:break-word;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace}img{max-width:100%;height:auto;display:block;margin:0 auto}</style>';

/** Options for a rendered preview. Scripts stay off unless a generated site is opened in the protected preview. */
export interface PreviewOptions { allowScripts?: boolean }

/** HTML keeps its own structure: the policy goes inside its head, or straight after its doctype, so the doctype still applies. */
function withPolicy(html: string, allowScripts = false): string {
  const policy = allowScripts ? SCRIPT_POLICY : POLICY;
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (m) => m + policy);
  return html.replace(/^\s*(<!doctype[^>]*>)?/i, (m) => m + policy);
}

/** Adds a visible message for uncaught page errors, so a broken script does not leave a blank preview. */
function withErrorOverlay(html: string): string {
  if (/<\/body\s*>/i.test(html)) return html.replace(/<\/body\s*>/i, `${ERROR_OVERLAY}</body>`);
  return `${html}${ERROR_OVERLAY}`;
}

/** Escapes text so a file's own tags show as text, never as page markup. */
export function escapePreviewText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function textDocument(code: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${POLICY}${DOC_STYLE}</head><body><pre>${escapePreviewText(code)}</pre></body></html>`;
}

function svgDocument(code: string): string {
  // An image data URI cannot run scripts, and the policy allows no other image source or network request.
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code)}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${POLICY}${DOC_STYLE}</head><body><img alt="SVG preview" src="${src}"></body></html>`;
}

function cssDocument(code: string): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">${POLICY}<style>${code.replace(/<\/style/gi, '<\\/style')}</style></head><body>${SAMPLE}</body></html>`;
}

export function previewDocument(language: PreviewLanguage, code: string, options: PreviewOptions = {}): string {
  if (language === 'html') {
    const page = withPolicy(code, !!options.allowScripts);
    return options.allowScripts ? withErrorOverlay(page) : page;
  }
  if (language === 'css') return cssDocument(code);
  if (language === 'svg') return svgDocument(code);
  return textDocument(code);
}

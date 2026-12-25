/**
 * Builds the page a preview shows. HTML is shown as written. CSS is shown on a small sample so the styles have something to act on.
 * SVG, Markdown, JSON and plain text are also shown in a safe page, so a file can be viewed without opening another app.
 * Every preview carries a Content-Security-Policy that blocks all network requests (images, stylesheets, fonts, frames), so a
 * preview cannot reach the internet even with scripts off. Pure: the component (components/CodePreview.tsx) loads the result.
 */
export type PreviewLanguage = 'html' | 'css' | 'svg' | 'markdown' | 'text' | 'json';

const SAMPLE = '<h1>Heading</h1><p>A paragraph of sample text, with a <a href="#">link</a>.</p><ul><li>One</li><li>Two</li></ul><button>Button</button>';
/** Inline styles and data: images are allowed; nothing else is fetched. */
const POLICY = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">';
const DOC_STYLE = '<style>html,body{margin:0;padding:0}body{padding:16px;background:#fff;color:#111;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}pre{margin:0;white-space:pre-wrap;word-break:break-word;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace}img{max-width:100%;height:auto;display:block;margin:0 auto}</style>';

/** HTML keeps its own structure: the policy goes inside its head, or straight after its doctype, so the doctype still applies. */
function withPolicy(html: string): string {
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (m) => m + POLICY);
  return html.replace(/^\s*(<!doctype[^>]*>)?/i, (m) => m + POLICY);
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

export function previewDocument(language: PreviewLanguage, code: string): string {
  if (language === 'html') return withPolicy(code);
  if (language === 'css') return cssDocument(code);
  if (language === 'svg') return svgDocument(code);
  return textDocument(code);
}

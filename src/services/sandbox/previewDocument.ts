/**
 * Builds the page a preview shows. HTML is shown as written. CSS is shown on a small sample so the styles have something to act on.
 * Every preview carries a Content-Security-Policy that blocks all network requests (images, stylesheets, fonts, frames), so a
 * preview cannot reach the internet even with scripts off. Pure: the component (components/CodePreview.tsx) loads the result.
 */
const SAMPLE = '<h1>Heading</h1><p>A paragraph of sample text, with a <a href="#">link</a>.</p><ul><li>One</li><li>Two</li></ul><button>Button</button>';
/** Inline styles and data: images are allowed; nothing else is fetched. */
const POLICY = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">';

/** HTML keeps its own structure: the policy goes inside its head, or straight after its doctype, so the doctype still applies. */
function withPolicy(html: string): string {
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (m) => m + POLICY);
  return html.replace(/^\s*(<!doctype[^>]*>)?/i, (m) => m + POLICY);
}

export function previewDocument(language: 'html' | 'css', code: string): string {
  if (language === 'html') return withPolicy(code);
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">${POLICY}<style>${code.replace(/<\/style/gi, '<\\/style')}</style></head><body>${SAMPLE}</body></html>`;
}

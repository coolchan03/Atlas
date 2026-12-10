/**
 * Builds the page a preview shows. HTML is shown as written. CSS is shown on a small sample so the styles have something to act on.
 * Pure: the component (components/CodePreview.tsx) loads the result with scripts turned off.
 */
const SAMPLE = '<h1>Heading</h1><p>A paragraph of sample text, with a <a href="#">link</a>.</p><ul><li>One</li><li>Two</li></ul><button>Button</button>';

export function previewDocument(language: 'html' | 'css', code: string): string {
  if (language === 'html') return code;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${code.replace(/<\/style/gi, '<\\/style')}</style></head><body>${SAMPLE}</body></html>`;
}

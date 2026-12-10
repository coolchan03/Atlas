import { previewDocument } from '../../../src/services/sandbox/previewDocument';

describe('preview page', () => {
  it('shows HTML as written', () => {
    expect(previewDocument('html', '<h1>Hi</h1>')).toBe('<h1>Hi</h1>');
  });

  it('puts CSS on a sample page so the styles show', () => {
    const page = previewDocument('css', 'h1 { color: red; }');
    expect(page).toContain('<style>h1 { color: red; }</style>');
    expect(page).toContain('<h1>Heading</h1>');
  });

  it('cannot close the style tag early', () => {
    expect(previewDocument('css', 'p{}</style><script>x()</script>')).not.toContain('</style><script>');
  });
});

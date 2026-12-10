import { pyodidePage, PYODIDE_URL } from '../../../src/services/sandbox/pyodidePage';

describe('Python page', () => {
  it('loads the engine from its official CDN and runs the program', () => {
    const page = pyodidePage('req-1', 'print(2 + 3)');
    expect(page).toContain(`<script src="${PYODIDE_URL}"></script>`);
    expect(page).toContain('"print(2 + 3)"');
    expect(page).toContain('"req-1"');
  });

  it('keeps program text from closing the script tag or the page', () => {
    const page = pyodidePage('r', 'print("</script><script>alert(1)</script>")');
    expect(page.match(/<\/script>/g)?.length).toBe(2);
  });
});

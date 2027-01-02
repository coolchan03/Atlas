/** Test in sandbox: a multi-file website is checked as one page with its CSS and JS inlined, and its controls pressed. */
import { testWrittenFiles } from '../../../src/coding/sandboxTestRun';
import { codeSandbox } from '../../../src/services/sandbox/codeSandbox';

jest.mock('../../../src/services/sandbox/codeSandbox', () => ({
  codeSandbox: { isAttached: jest.fn(() => true), checkPage: jest.fn() },
}));
jest.mock('../../../src/coding/openSafePreview', () => ({ openSafePreview: jest.fn(() => 'none') }));

const checkPage = codeSandbox.checkPage as jest.Mock;
const site = [
  { path: 'index.html', content: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><button id="go">Go</button><p id="out">Ready</p><script src="app.js"></script></body></html>' },
  { path: 'styles.css', content: 'body { color: #111; }' },
  { path: 'app.js', content: 'document.getElementById("go").addEventListener("click", () => { document.getElementById("out").textContent = "Done"; });' },
];

beforeEach(() => jest.clearAllMocks());

it('checks the site as one protected page with linked CSS and JS, and presses its controls', async () => {
  (codeSandbox.isAttached as jest.Mock).mockReturnValue(true);
  checkPage.mockResolvedValue({ ok: true, output: 'Done', controls: { total: 1, exercised: 1, inactive: [] } });
  const text = await testWrittenFiles(site);
  expect(text).toContain('PASS index.html');
  expect(text).toContain('Controls checked: 1 of 1, all changed the page.');
  expect(text).not.toContain('FAIL app.js');
  const [document, options] = checkPage.mock.calls[0];
  expect(document).toContain('<style data-atlas-source="styles.css">body { color: #111; }</style>');
  expect(document).toContain('<script data-atlas-source="app.js">');
  expect(options).toEqual({ exerciseControls: true });
});

it('fails the site when a control does nothing and names the control', async () => {
  (codeSandbox.isAttached as jest.Mock).mockReturnValue(true);
  checkPage.mockResolvedValue({ ok: true, output: 'Ready', controls: { total: 2, exercised: 2, inactive: ['Go'] } });
  const text = await testWrittenFiles(site);
  expect(text).toContain('FAIL index.html');
  expect(text).toContain('The control "Go" did nothing visible when pressed or changed.');
});

it('says plainly when the runtime check could not run', async () => {
  (codeSandbox.isAttached as jest.Mock).mockReturnValue(false);
  const text = await testWrittenFiles(site);
  expect(text).toContain('PASS index.html');
  expect(text).toContain('The runtime page check was not available');
  expect(checkPage).not.toHaveBeenCalled();
});

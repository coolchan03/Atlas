/**
 * Coding Mode acceptance tests for a plain-language website request with real controls. The model and device
 * boundaries are faked; the real coding run, website preview builder, sandbox check call, control press report,
 * correction step and preview-open call are exercised together. This file is a test fixture only: the app ships no
 * built-in website, sample or template.
 */
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { runCodingTask } from '../../../src/coding/codingTool';
import { codeSandbox } from '../../../src/services/sandbox/codeSandbox';
import { openSafePreview } from '../../../src/coding/openSafePreview';
import { extractVisibleText } from '../../../src/coding/sitePreview';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  readWholeText: jest.fn(),
  writeFile: jest.fn(),
  workspaceDir: jest.fn(async () => '/workspace'),
  readBudget: () => 6000,
}));
jest.mock('../../../src/services/sandbox/codeSandbox', () => ({
  codeSandbox: { isAttached: jest.fn(() => true), checkPage: jest.fn() },
}));
jest.mock('../../../src/coding/openSafePreview', () => ({ openSafePreview: jest.fn(() => 'beside') }));

const files = new Map<string, string>();
const model = completeSmallTask as jest.Mock;
const checkPage = codeSandbox.checkPage as jest.Mock;
const promptOf = (call: number): string => model.mock.calls[call][0][0].content;

const PANEL_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Workshop Panel</title><link rel="stylesheet" href="styles.css"></head><body><header><h1>Workshop Panel</h1></header><main id="panel"><p id="count">Count: 0</p><button id="countBtn">Add one</button><label><input type="checkbox" id="power"> Power switch</label><label>Speed <input type="range" id="speed" min="1" max="5" value="1"></label></main><script src="app.js"></script></body></html>';
const PANEL_CSS = 'body { color: #111; } h1 { color: #123456; }';

const brokenSite = [
  { path: 'index.html', summary: 'Adds the control panel page.', content: PANEL_HTML },
  { path: 'styles.css', summary: 'Styles the panel.', content: PANEL_CSS },
  { path: 'app.js', summary: 'Adds the control handlers.', content: 'throw new Error("panel-broken");' },
];

const deadControlSite = [
  { path: 'index.html', summary: 'Keeps the control panel page.', content: PANEL_HTML },
  { path: 'styles.css', summary: 'Keeps the styles.', content: PANEL_CSS },
  { path: 'app.js', summary: 'Adds the count button only.', content: 'document.getElementById("countBtn").addEventListener("click", () => {}); // dead-control' },
];

const fixedSite = [
  { path: 'index.html', summary: 'Keeps the control panel page.', content: PANEL_HTML },
  { path: 'styles.css', summary: 'Keeps the styles.', content: PANEL_CSS },
  {
    path: 'app.js',
    summary: 'Wires the count button, power switch and speed lever.',
    content: 'let n = 0; document.getElementById("countBtn").addEventListener("click", () => { n += 1; document.getElementById("count").textContent = "Count: " + n; }); document.getElementById("power").addEventListener("change", (e) => { document.body.classList.toggle("on", e.target.checked); }); document.getElementById("speed").addEventListener("input", (e) => { document.getElementById("count").textContent = "Speed: " + e.target.value; });',
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? `File not found: ${p}`);
  (DT.readWholeText as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? null);
  (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { files.set(p, c); return `Saved ${p} (${c.length} characters).`; });
  (codeSandbox.isAttached as jest.Mock).mockReturnValue(true);
  checkPage.mockImplementation(async (html: string) => {
    if (html.includes('panel-broken')) return { ok: false, output: '', error: 'Error: panel-broken' };
    if (html.includes('dead-control')) {
      return { ok: true, output: 'Workshop Panel Count: 0 Power switch Speed', controls: { total: 3, exercised: 3, inactive: ['Speed'] } };
    }
    const visible = extractVisibleText(html).replace('Count: 0', 'Count: 1');
    return { ok: true, output: visible, controls: { total: 3, exercised: 3, inactive: [] } };
  });
  (openSafePreview as jest.Mock).mockReturnValue('beside');
});

describe('Coding Mode: build a website with controls that work', () => {
  it('creates the files, opens a real multi-file preview with CSS and JS inlined, fixes one runtime error, checks the controls, and explains where the files are', async () => {
    model
      .mockResolvedValueOnce(JSON.stringify({ files: brokenSite }))
      .mockResolvedValueOnce(JSON.stringify({ files: fixedSite }));

    const reply = await runCodingTask('build a small website with a count button, a power switch and a speed lever');

    expect(model).toHaveBeenCalledTimes(2);
    expect(promptOf(1)).toContain('website preview check found problems');
    expect(promptOf(1)).toContain('panel-broken');
    expect(files.get('index.html')).toContain('Workshop Panel');
    expect(files.get('styles.css')).toContain('#123456');
    expect(files.get('app.js')).toContain('addEventListener');

    expect(checkPage).toHaveBeenCalledTimes(2);
    expect(checkPage.mock.calls[0][1]).toEqual({ exerciseControls: true });
    expect(checkPage.mock.calls[1][1]).toEqual({ exerciseControls: true });
    const previewSource = checkPage.mock.calls[1][0] as string;
    expect(previewSource).toContain('<style data-atlas-source="styles.css">body { color: #111; } h1 { color: #123456; }</style>');
    expect(previewSource).toContain('<script data-atlas-source="app.js">');
    expect(previewSource).toContain('addEventListener');
    expect(previewSource).toContain('default-src * data: blob:');
    expect(previewSource).toContain('connect-src *');

    expect(openSafePreview).toHaveBeenCalledTimes(1);
    const [preview] = (openSafePreview as jest.Mock).mock.calls[0];
    expect(preview.path).toBe('index.html');
    expect(preview.language).toBe('html');
    expect(preview.code).toContain('Workshop Panel');
    expect(preview.code).toContain('addEventListener');
    expect(preview.code).toContain("script-src * 'unsafe-inline'");
    expect(preview).toMatchObject({ allowScripts: true });

    expect(reply).toContain('Website preview: Preview checked with no page errors.');
    expect(reply).toContain('Controls checked: 3 of 3, all changed the page.');
    expect(reply).toContain('The preview "index.html" is open beside the chat.');
    expect(reply).toContain('Saved in: /workspace');
    expect(reply).toContain('File actions: Created index.html');
  });

  it('reports a control that does nothing and asks for one correction that wires it up', async () => {
    model
      .mockResolvedValueOnce(JSON.stringify({ files: deadControlSite }))
      .mockResolvedValueOnce(JSON.stringify({ files: fixedSite }));

    const reply = await runCodingTask('build a small website with a count button, a power switch and a speed lever');

    expect(model).toHaveBeenCalledTimes(2);
    expect(promptOf(1)).toContain('The control "Speed" did nothing visible when pressed or changed.');
    expect(checkPage).toHaveBeenCalledTimes(2);
    expect(files.get('app.js')).toContain('"speed"');
    expect(reply).toContain('Controls checked: 3 of 3, all changed the page.');
    expect(reply).toContain('The preview "index.html" is open beside the chat.');
  });

  it('opens the updated preview after a requested correction', async () => {
    model.mockResolvedValueOnce(JSON.stringify({ files: fixedSite }));
    await runCodingTask('build a small website with a control panel');
    expect((openSafePreview as jest.Mock).mock.calls[0][0].code).toContain('Workshop Panel');

    model.mockResolvedValueOnce(JSON.stringify({
      files: [{ path: 'index.html', content: PANEL_HTML.replace(/Workshop Panel/g, 'Evening Panel'), summary: 'Changes the heading.' }],
    }));
    const reply = await runCodingTask('Change the heading to Evening Panel');
    expect(files.get('index.html')).toContain('Evening Panel');
    expect(openSafePreview).toHaveBeenCalledTimes(2);
    expect((openSafePreview as jest.Mock).mock.calls[1][0].code).toContain('Evening Panel');
    expect(reply).toContain('Evening Panel');
  });

  it('reports a missing stylesheet, asks for one fix, and says when the problem remains', async () => {
    const missing = [{ path: 'index.html', content: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><h1>Workshop</h1></body></html>' }];
    model.mockResolvedValue(JSON.stringify({ files: missing }));
    const reply = await runCodingTask('build a small website with a control panel');
    expect(model).toHaveBeenCalledTimes(2);
    expect(promptOf(1)).toContain('styles.css');
    expect(reply).toContain('The website check found problems');
    expect(reply).toContain('styles.css');
    expect(files.get('index.html')).toContain('Workshop');
    expect(openSafePreview).toHaveBeenCalledTimes(1);
  });

  it('preserves files and explains the result when the preview is unavailable', async () => {
    (codeSandbox.isAttached as jest.Mock).mockReturnValue(false);
    (openSafePreview as jest.Mock).mockReturnValue('none');
    model.mockResolvedValueOnce(JSON.stringify({ files: fixedSite }));
    const reply = await runCodingTask('build a small website with a control panel');
    expect(files.get('index.html')).toContain('Workshop Panel');
    expect(reply).toContain('The runtime page check was not available');
    expect(reply).toContain('the in-app preview could not open');
    expect(checkPage).not.toHaveBeenCalled();
  });

  it('stops on a declined write and keeps the files written before it', async () => {
    (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => {
      if (p === 'styles.css') return 'The user declined writing styles.css.';
      files.set(p, c);
      return `Saved ${p} (${c.length} characters).`;
    });
    model.mockResolvedValueOnce(JSON.stringify({ files: brokenSite }));
    const reply = await runCodingTask('build a small website with a control panel');
    expect(reply).toMatch(/Stopped: styles.css was not written/);
    expect(reply).toContain('index.html');
    expect(files.has('styles.css')).toBe(false);
    expect(openSafePreview).not.toHaveBeenCalled();
  });

  it('stops on cancellation without starting a correction turn, and keeps written files', async () => {
    model.mockResolvedValueOnce(JSON.stringify({ files: fixedSite }));
    checkPage.mockRejectedValueOnce(new Error('The person stopped the agent. Do not browse or run code again unless they ask you to.'));
    const reply = await runCodingTask('build a small website with a control panel');
    expect(model).toHaveBeenCalledTimes(1);
    expect(files.get('index.html')).toContain('Workshop Panel');
    expect(reply).toMatch(/Stopped: The person stopped the agent/);
    expect(reply).toContain('Files written before the stop were kept: index.html, styles.css, app.js');
    expect(openSafePreview).not.toHaveBeenCalled();
  });

  it('reports malformed model output without writing any file', async () => {
    model.mockResolvedValueOnce('not json at all');
    await expect(runCodingTask('build a small website with a control panel')).rejects.toThrow(/did not return a file list/);
    expect(files.size).toBe(0);
    expect(openSafePreview).not.toHaveBeenCalled();
  });
});

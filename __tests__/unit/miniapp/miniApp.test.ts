import { buildMiniApp, extractPage, runMiniAppTool } from '../../../src/miniapp/miniApp';
import { codeSandbox } from '../../../src/services/sandbox/codeSandbox';
import { completeSmallTask } from '../../../src/services/engines';
import { createWebPage } from '../../../src/atlasTools/deviceTools';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ createWebPage: jest.fn(async (name: string) => `Saved ${name}.`) }));

const GOOD = '<!doctype html><html><body><button id="b">Add</button><p id="n">0</p><script>document.getElementById("b").onclick=()=>{};</script></body></html>';
const BROKEN = '<html><body><div><p>Counter</body></html>';
const reply = (html: string) => `Here it is:\n\`\`\`html\n${html}\n\`\`\``;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(codeSandbox, 'checkPage').mockResolvedValue({ ok: true, output: 'Add 0' });
});

it('pulls the page out of a fenced reply, or from the first tag', () => {
  expect(extractPage(reply(GOOD))).toBe(GOOD);
  expect(extractPage(`Sure. ${GOOD}`)).toBe(GOOD);
  expect(extractPage('I cannot do that.')).toBe('');
});

it('saves a page that passes both checks and says so', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce(reply(GOOD));
  const out = await buildMiniApp('counter', 'a counter with an add button');
  expect(out).toContain('The page passed the checks. Saved counter.');
  expect(completeSmallTask).toHaveBeenCalledTimes(1);
  expect(createWebPage).toHaveBeenCalledWith('counter', GOOD);
});

it('gives the model one chance to fix a page with problems, and saves the fixed one', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce(reply(BROKEN)).mockResolvedValueOnce(reply(GOOD));
  const out = await buildMiniApp('counter', 'a counter');
  expect(out).toContain('The first try had problems, and the second passed the checks.');
  expect((completeSmallTask as jest.Mock).mock.calls[1][0][0].content).toContain('This web page has problems');
  expect(createWebPage).toHaveBeenCalledWith('counter', GOOD);
});

it('saves a page that still fails after the fix, and does not call it working', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(reply(BROKEN));
  jest.spyOn(codeSandbox, 'checkPage').mockResolvedValue({ ok: false, output: '', error: 'ReferenceError: x is not defined' });
  const out = await buildMiniApp('counter', 'a counter');
  expect(out).toContain('still has problems after one fix, so it may not work yet');
  expect(out).toContain('ReferenceError: x is not defined');
  expect(createWebPage).toHaveBeenCalledTimes(1);
});

it('asks for a brief and for a page when the model gives none', async () => {
  expect(await buildMiniApp('x', '  ')).toBe('Say what the mini-app should do.');
  (completeSmallTask as jest.Mock).mockResolvedValueOnce('I cannot do that.');
  expect(await buildMiniApp('x', 'a game')).toContain('did not write a page');
  expect(createWebPage).not.toHaveBeenCalled();
  await expect(runMiniAppTool({})).rejects.toThrow('Missing required parameter: brief');
});

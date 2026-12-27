/**
 * Audit B09: a failed screen action becomes a structured error ToolResult, not a success-shaped sentence.
 * The dispatcher, the audit gate and plain callers must all see the failure.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { runScreenTool, runScreenToolOutput } from '../../../src/windowsHost/screenTools';
import { useDesktopSettings } from '../../../src/windowsHost/desktopSettings';

const host = globalThis as { atlasHost?: unknown };

beforeEach(() => {
  useDesktopSettings.setState({ screenControl: true });
  useToolAudit.setState({ entries: [] });
  useToolApprovals.setState({ allowedByChat: {} });
  host.atlasHost = {
    ext: async (name: string) => {
      if (name === 'screen:control:status') return { enabled: useDesktopSettings.getState().screenControl };
      throw new Error('The last look is more than 10 seconds old. Look at the screen again first.');
    },
  };
});
afterAll(() => { delete host.atlasHost; });

it('throws from runScreenToolOutput when the screen action fails', async () => {
  await expect(runScreenToolOutput('screen_click', { element: 1 })).rejects.toThrow(/last look is more than 10 seconds old/);
  await expect(runScreenToolOutput('screen_wait', { seconds: 1 })).rejects.toThrow(/last look/);
});

it('throws when screen control is off instead of returning a success-shaped string', async () => {
  useDesktopSettings.setState({ screenControl: false });
  await expect(runScreenToolOutput('screen_look', {})).rejects.toThrow(/Screen control is off/);
  // The legacy text helper still gives a readable sentence for callers that only want text.
  await expect(runScreenTool('screen_look', {})).resolves.toMatch(/That did not happen: Screen control is off/);
});

it('turns a failed screen action into a failed ToolResult with the error and no content', async () => {
  const result = await executeToolCall({ id: 'screen-fail', name: 'screen_click', arguments: { element: 2 } });
  expect(result.content).toBe('');
  expect(result.error).toMatch(/last look is more than 10 seconds old/);
  expect(result.status).toBeUndefined(); // the gate normalizes it; executeToolCall leaves status to normalizeToolResult
  expect(result.attachments).toBeUndefined();
});

it('the tool gate records the failed screen action as an error, not ok', async () => {
  useToolApprovals.getState().allowForChat('chat-screen', 'screen_look');
  const call = { id: 'screen-gate', name: 'screen_look', arguments: {} };
  const result = await runGatedTool(call, 'chat-screen', async () => executeToolCall(call));
  expect(result.status).toBe('error');
  expect(result.error).toMatch(/last look is more than 10 seconds old/);
  const entry = useToolAudit.getState().entries[0];
  expect(entry.tool).toBe('screen_look');
  expect(entry.status).toBe('error');
});

it('a refused screen action off switch is a real error through the dispatcher', async () => {
  useDesktopSettings.setState({ screenControl: false });
  const result = await executeToolCall({ id: 'screen-off', name: 'screen_look', arguments: {} });
  expect(result.content).toBe('');
  expect(result.error).toMatch(/Screen control is off/);
});

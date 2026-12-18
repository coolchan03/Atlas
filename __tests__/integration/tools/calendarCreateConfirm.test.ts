import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import type { ToolCall } from '../../../src/services/tools/types';
import { answerApprovalPrompt } from '../../helpers/answerApprovalPrompt';

const CHAT = 'chat-calendar-test';

it('asks before creating a calendar event and writes only after a yes', async () => {
  useToolApprovals.setState({ allowedByChat: {} });
  const add = jest.spyOn(DT, 'addCalendarEvent').mockResolvedValue('Opened the calendar.');
  const call: ToolCall = { id: 'cal1', name: 'add_calendar_event', arguments: { title: 'Dentist', start: '2026-12-11T09:00' } };

  const [refused] = await Promise.all([runGatedTool(call, CHAT, () => executeToolCall(call)), answerApprovalPrompt('deny')]);
  expect(refused.error).toMatch(/did not allow the "add_calendar_event" tool/);
  expect(add).not.toHaveBeenCalled();

  useToolApprovals.getState().allowForChat(CHAT, 'add_calendar_event');
  const ran = await runGatedTool(call, CHAT, () => executeToolCall(call));
  expect(ran.error).toBeUndefined();
  expect(add).toHaveBeenCalledTimes(1);
  add.mockRestore();
});

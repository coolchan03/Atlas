import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import type { ToolCall } from '../../../src/services/tools/types';
import { answerApprovalPrompt } from '../../helpers/answerApprovalPrompt';

const CHAT = 'chat-calendar-edit-test';

it('asks before editing a calendar event and opens it only after a yes', async () => {
  useToolApprovals.setState({ allowedByChat: {} });
  const edit = jest.spyOn(DT, 'editCalendarEvent').mockResolvedValue('Opened the calendar event for editing.');
  const call: ToolCall = {
    id: 'cal-edit-1', name: 'edit_calendar_event', arguments: { ref: '42', title: 'Dentist at 10' },
    context: { userMessage: 'Move my dentist appointment to 10' },
  };

  const [refused] = await Promise.all([runGatedTool(call, CHAT, () => executeToolCall(call)), answerApprovalPrompt('deny')]);
  expect(refused.error).toMatch(/did not allow the "edit_calendar_event" tool/);
  expect(edit).not.toHaveBeenCalled();

  useToolApprovals.getState().allowForChat(CHAT, 'edit_calendar_event');
  const ran = await runGatedTool(call, CHAT, () => executeToolCall(call));
  expect(ran.error).toBeUndefined();
  expect(edit).toHaveBeenCalledWith(expect.objectContaining({ ref: '42', title: 'Dentist at 10', match: '', start: '', end: '' }));
  edit.mockRestore();
});

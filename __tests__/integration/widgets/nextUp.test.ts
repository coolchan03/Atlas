/**
 * The home-screen widget shows what is due next: upcoming enabled tasks in time order, and the schedule's changes reach the widget.
 * Real schedule and widget stores; the clock is fixed.
 */
import { nextUpContent, startNextUpWidget } from '../../../src/widgets/nextUp';
import { useSchedule, type ScheduledTask } from '../../../src/schedule/store';
import { useWidgetContent } from '../../../src/widgets/store';

const task = (over: Partial<ScheduledTask>): ScheduledTask => ({
  id: over.id ?? 'x', name: 'Task', kind: 'prompt', prompt: '', repeat: 'daily', hour: 9, minute: 0, enabled: true, ...over,
} as ScheduledTask);

const at = (h: number, m: number) => new Date(2026, 11, 7, h, m).getTime();
const now = at(8, 0);

describe('next-up widget', () => {
  it('lists the next enabled tasks by time, and leaves out disabled ones', () => {
    const content = nextUpContent([
      task({ id: 'late', name: 'Take the bins out', hour: 18, minute: 30 }),
      task({ id: 'early', name: 'Take pills', hour: 9, minute: 15 }),
      task({ id: 'off', name: 'Old reminder', enabled: false, hour: 8, minute: 30 }),
    ], now);
    expect(content).toEqual({ title: 'Next up', lines: ['09:15 Take pills', '18:30 Take the bins out'] });
  });

  it('says so when nothing is scheduled', () => {
    expect(nextUpContent([], now)).toEqual({ title: 'Nothing scheduled', lines: [] });
  });

  it('keeps the widget current when the schedule changes', () => {
    const stop = startNextUpWidget();
    useSchedule.setState({ tasks: [task({ id: 'b', name: 'Call the bank', hour: 10, minute: 0 })] });
    expect(useWidgetContent.getState().content.lines).toEqual(['10:00 Call the bank']);
    stop();
  });
});
